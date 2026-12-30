// musiccluster/src/workers/kmeans-worker.ts
// Remove tf-kmeans import, rely only on tfjs core
// import * as KMeans from 'tf-kmeans'; 
import * as tf from '@tensorflow/tfjs';

console.log('[KMeans Worker] Loading TensorFlow.js backend...');
// Optional: Set backend explicitly if needed
// tf.setBackend('wasm').then(() => console.log('[KMeans Worker] WASM backend set.'));
tf.ready().then(() => {
    console.log(`[KMeans Worker] TensorFlow.js backend: ${tf.getBackend()}`);
});

// --- Worker State ---
let datasetTensor: tf.Tensor2D | null = null;
let currentCentroidsTensor: tf.Tensor2D | null = null;
let k: number = 0;
let songIds: string[] = [];
let currentIteration: number = 0;
let isTrainingInitialized: boolean = false;

// --- Interfaces for Worker Communication ---
interface InitializeTrainingPayload {
    reducedData: Array<{[key: string]: number}> | number[][]; // Expect potentially object array
    songIds: string[];
    k: number;
}

interface AssignNewPointsPayload {
    newReducedData: number[][];
    songIds: string[];
    centroids: number[][];
}

interface StepCompletePayload {
    iteration: number;
    centroids: number[][];
    assignments: number[];
    songIds: string[];
}

interface InitializationCompletePayload {
    iteration: number;
    initialCentroids: number[][];
    initialAssignments: number[];
    songIds: string[];
}

interface KMeansErrorPayload {
    error: string;
    whileDoing?: 'init' | 'step' | 'reset' | 'conversion' | 'assignment';
}

// Define message types for receiving
type WorkerRecvMessageData =
    | { type: 'initializeTraining', payload: InitializeTrainingPayload }
    | { type: 'runNextStep' }
    | { type: 'resetTraining' }
    | { type: 'assignNewPoints', payload: AssignNewPointsPayload };

interface AssignNewPointsCompletePayload {
    assignments: number[];
    songIds: string[];
}

// Define message types for sending
type WorkerSendMessageData =
    | { type: 'initializationComplete', payload: InitializationCompletePayload }
    | { type: 'stepComplete', payload: StepCompletePayload }
    | { type: 'resetComplete' }
    | { type: 'kmeansError', payload: KMeansErrorPayload }
    | { type: 'assignNewPointsComplete', payload: AssignNewPointsCompletePayload };

// Helper to post messages with type safety
const postMsg = (message: WorkerSendMessageData) => {
    self.postMessage(message);
};

// Helper function to calculate assignments
const calculateAssignments = (data: tf.Tensor2D, centroids: tf.Tensor2D): tf.Tensor1D => {
    return tf.tidy(() => {
        // Expand dims to enable broadcasting for distance calculation
        const expandedData = data.expandDims(1);      // Shape: [numPoints, 1, numDims]
        const expandedCentroids = centroids.expandDims(0); // Shape: [1, k, numDims]

        // Calculate squared distances (efficient)
        const diff = tf.sub(expandedData, expandedCentroids); // Broadcasting
        const squaredDist = tf.sum(tf.square(diff), 2);  // Sum along dimension 2 (numDims)
                                                        // Shape: [numPoints, k]

        // Find the index of the minimum distance (closest centroid)
        const assignments = tf.argMin(squaredDist, 1);     // Find min along dimension 1 (k)
                                                        // Shape: [numPoints]
        return assignments as tf.Tensor1D; // Explicit cast might help type checker
    });
};

// Helper function to update centroids
// Mark as async because booleanMaskAsync is used
// Remove tf.tidy and manage memory manually
const updateCentroids = async (data: tf.Tensor2D, assignments: tf.Tensor1D, k: number, oldCentroids: tf.Tensor2D): Promise<tf.Tensor2D> => {
    const newCentroidsList: tf.Tensor1D[] = []; // Collect new centroids (or reused old ones)
    const tensorsToDisposeLoop: tf.Tensor[] = []; // Tensors created inside the loop

    for (let i = 0; i < k; i++) {
        let clusterMask: tf.Tensor | null = null;
        let clusterPoints: tf.Tensor | null = null;
        let meanCentroid: tf.Tensor | null = null;
        try {
            // Get mask for points assigned to cluster i
            clusterMask = tf.equal(assignments, tf.scalar(i, 'int32'));
            
            // Get the points assigned to this cluster using await
            clusterPoints = await tf.booleanMaskAsync(data, clusterMask);
            tensorsToDisposeLoop.push(clusterPoints); // Add clusterPoints for disposal

            // Check if the cluster is empty
            if (clusterPoints.shape[0] === 0) {
                console.warn(`[KMeans Worker] Cluster ${i} is empty. Reusing old centroid.`);
                // Reuse the old centroid for this cluster (slicing creates a new tensor view)
                const oldCentroidForCluster = oldCentroids.slice([i, 0], [1, oldCentroids.shape[1]]).squeeze<tf.Tensor1D>([0]);
                // We don't own oldCentroidForCluster memory directly (it's from oldCentroids), 
                // but we need to keep it for stacking. Stacking creates a new tensor.
                newCentroidsList.push(oldCentroidForCluster);
            } else {
                // Calculate the mean of the points in the cluster
                meanCentroid = tf.mean(clusterPoints, 0);
                tensorsToDisposeLoop.push(meanCentroid); // Add meanCentroid for disposal
                newCentroidsList.push(meanCentroid as tf.Tensor1D); // Cast needed
            }
        } finally {
            // Dispose tensors created in this iteration (mask)
            if (clusterMask) tensorsToDisposeLoop.push(clusterMask);
            // clusterPoints and meanCentroid are added above if created
        }
    }
    
    // Stack the new centroids into a single tensor
    const newCentroidsTensor = tf.stack(newCentroidsList); 
    // Now dispose all intermediate tensors created in the loop
    tf.dispose(tensorsToDisposeLoop);
    // Also dispose the sliced views from oldCentroids if they were added to newCentroidsList
    // (stack should copy data, making this safe, but explicit disposal is cleaner)

    // Return the final stacked tensor (caller will keep/dispose)
    return newCentroidsTensor as tf.Tensor2D;
};

// --- Main Message Handler ---
const handleMessage = async (event: MessageEvent<WorkerRecvMessageData>) => {
    console.log('[KMeans Worker] Received message:', event.data.type);
    const { type } = event.data;

    // --- Reset Training ---
    if (type === 'resetTraining') {
        console.log('[KMeans Worker] Resetting training state...');
        // Dispose tensors individually after null checks (Corrected)
        if (datasetTensor && !datasetTensor.isDisposed) tf.dispose(datasetTensor);
        if (currentCentroidsTensor && !currentCentroidsTensor.isDisposed) tf.dispose(currentCentroidsTensor);
        // Reset state variables
        datasetTensor = null;
        currentCentroidsTensor = null;
        k = 0;
        songIds = [];
        currentIteration = 0;
        isTrainingInitialized = false;
        postMsg({ type: 'resetComplete' });
        console.log('[KMeans Worker] Reset complete.');
        return;
    }

    // --- Initialize Training ---
    if (type === 'initializeTraining') {
        // MODIFICATION START: Always reset state *before* initializing
        // This handles potential race conditions where resetTraining hasn't finished
        // or allows re-initialization directly via this message.
        console.log('[KMeans Worker] Ensuring previous state is reset before initialization...');
        if (datasetTensor && !datasetTensor.isDisposed) tf.dispose(datasetTensor);
        if (currentCentroidsTensor && !currentCentroidsTensor.isDisposed) tf.dispose(currentCentroidsTensor);
        datasetTensor = null;
        currentCentroidsTensor = null;
        // k, songIds will be overwritten by payload
        currentIteration = 0;
        isTrainingInitialized = false; // Explicitly set to false before starting
        // MODIFICATION END

        /* // REMOVED Original Check:
        if (isTrainingInitialized) {
            postMsg({ type: 'kmeansError', payload: { error: 'Training already initialized. Reset first.', whileDoing: 'init' } });
            return;
        }
        */
        const { payload } = event.data; // Payload is InitializeTrainingPayload
        console.log('[KMeans Worker] Initializing training with payload:', JSON.stringify(payload).substring(0, 500) + '...');

        k = payload.k;
        songIds = payload.songIds;

        let localDatasetTensor: tf.Tensor2D | null = null;
        let localInitialCentroidsTensor: tf.Tensor2D | null = null;
        let localInitialAssignmentsTensor: tf.Tensor1D | null = null;

        try {
             // --- Data Validation and Formatting ---
            const reducedData = payload.reducedData;
            if (!reducedData || reducedData.length === 0 || !reducedData[0]) {
                throw new Error('Received empty or invalid reduced data format.');
            }
             if (reducedData.length !== songIds.length) {
                 throw new Error('Mismatch between number of data points and song IDs.');
             }
            if (reducedData.length < k) {
                throw new Error(`Insufficient data points (${reducedData.length}) for k=${k} clusters.`);
            }
            if (k <= 0) {
                throw new Error(`Invalid k value: ${k}. Must be > 0.`);
            }

            let formattedReducedData: number[][];
            // Check if conversion is needed (array of objects?)
            if (!Array.isArray(reducedData[0])) {
                console.log('[KMeans Worker] Converting received array of objects to number[][]...');
                if (typeof reducedData[0] !== 'object' || reducedData[0] === null) {
                    throw new Error('Received data elements are not arrays or objects.');
                }
                try {
                    formattedReducedData = (reducedData as Array<{[key: string]: number}>).map(obj => Object.values(obj));
                } catch (conversionError: unknown) {
                    let errorMessage = 'Unknown conversion error';
                    if (conversionError instanceof Error) {
                        errorMessage = conversionError.message;
                    } else if (typeof conversionError === 'string') {
                         errorMessage = conversionError;
                    }
                    throw new Error(`Failed to convert received data format: ${errorMessage}`);
                }
                console.log('[KMeans Worker] Conversion complete.');
            } else {
                // Already number[][] hopefully
                console.log('[KMeans Worker] Data received in number[][] format.');
                formattedReducedData = reducedData as number[][];
            }

             // --- Create Dataset Tensor ---
            const numRows = formattedReducedData.length;
            const numCols = formattedReducedData[0]?.length;
            if (!numCols || numCols === 0) {
                 throw new Error('Formatted data has rows with zero length.');
            }
            const shape: [number, number] = [numRows, numCols];
            const flatData = formattedReducedData.flat();
            if (flatData.length !== numRows * numCols) {
                 throw new Error(`Flattened data length (${flatData.length}) does not match shape (${numRows}*${numCols}=${numRows*numCols}).`);
            }
            localDatasetTensor = tf.tensor2d(flatData, shape);

            // --- Initialize Centroids (Random Selection from Data) ---
            console.log('[KMeans Worker] Initializing centroids randomly from dataset...');
            // Shuffle indices and pick the first k
            const indices = tf.util.createShuffledIndices(numRows);
            // Explicitly convert Uint32Array to number[] before creating tensor
            const initialCentroidIndicesArray = Array.from(indices.slice(0, k));
            const initialCentroidIndices = tf.tensor1d(initialCentroidIndicesArray, 'int32'); 
            localInitialCentroidsTensor = localDatasetTensor.gather(initialCentroidIndices);
            initialCentroidIndices.dispose(); // Dispose indices tensor

            // --- Calculate Initial Assignments ---
            console.log('[KMeans Worker] Calculating initial assignments...');
            localInitialAssignmentsTensor = calculateAssignments(localDatasetTensor, localInitialCentroidsTensor);

            // --- Store Tensors in Worker State ---
            datasetTensor = tf.keep(localDatasetTensor); // Keep tensors needed across steps
            currentCentroidsTensor = tf.keep(localInitialCentroidsTensor);
            
            // --- Prepare Data for Sending Back ---
            const initialCentroidsArray = await localInitialCentroidsTensor.array() as number[][];
            const initialAssignmentsArray = await localInitialAssignmentsTensor.array() as number[];

            // --- Mark as Initialized and Send ---            
            isTrainingInitialized = true;
            console.log('[KMeans Worker] Initialization complete.');
            postMsg({
                type: 'initializationComplete',
                payload: {
                    iteration: currentIteration,
                    initialCentroids: initialCentroidsArray,
                    initialAssignments: initialAssignmentsArray,
                    songIds: songIds
                }
            });

        } catch (initError: unknown) {
            console.error('[KMeans Worker] Error during initialization:', initError);
            // Dispose any tensors created before the error
            if (localDatasetTensor && !localDatasetTensor.isDisposed) tf.dispose(localDatasetTensor);
            if (localInitialCentroidsTensor && !localInitialCentroidsTensor.isDisposed) tf.dispose(localInitialCentroidsTensor);
            if (localInitialAssignmentsTensor && !localInitialAssignmentsTensor.isDisposed) tf.dispose(localInitialAssignmentsTensor);

            let errorMessage = 'Unknown initialization error';
            if (initError instanceof Error) {
                errorMessage = initError.message;
            } else if (typeof initError === 'string') {
                errorMessage = initError;
            }

            // Reset state variables just in case some were partially set
            datasetTensor = null;
            currentCentroidsTensor = null;
            currentIteration = 0;
            isTrainingInitialized = false;
            postMsg({ type: 'kmeansError', payload: { error: errorMessage, whileDoing: 'init' } });
        } finally {
             // Dispose ONLY local tensors that weren't kept (if they exist and aren't disposed)
             if (localDatasetTensor && !localDatasetTensor.isDisposed && localDatasetTensor !== datasetTensor) tf.dispose(localDatasetTensor);
             if (localInitialCentroidsTensor && !localInitialCentroidsTensor.isDisposed && localInitialCentroidsTensor !== currentCentroidsTensor) tf.dispose(localInitialCentroidsTensor);
             if (localInitialAssignmentsTensor && !localInitialAssignmentsTensor.isDisposed) tf.dispose(localInitialAssignmentsTensor);
             console.log(`[KMeans Worker] TensorFlow memory after init: ${JSON.stringify(tf.memory())}`);
        }
        return;
    }

    // --- Run Next Step ---
    if (type === 'runNextStep') {
        if (!isTrainingInitialized || !datasetTensor || !currentCentroidsTensor) {
            postMsg({ type: 'kmeansError', payload: { error: 'Training not initialized or tensors missing. Initialize first.', whileDoing: 'step' } });
            return;
        }

        currentIteration++;
        console.log(`[KMeans Worker] Running step ${currentIteration}...`);

        let assignmentsTensor: tf.Tensor1D | null = null;
        let nextCentroidsTensor: tf.Tensor2D | null = null;

        try {
            // --- Assignment Step ---
            console.log('[KMeans Worker] Calculating assignments...');
            assignmentsTensor = calculateAssignments(datasetTensor, currentCentroidsTensor);

            // --- Update Step ---
            console.log('[KMeans Worker] Updating centroids...');
            // Use await here as updateCentroids is now async
            nextCentroidsTensor = await updateCentroids(datasetTensor, assignmentsTensor, k, currentCentroidsTensor);

             // --- Update Worker State ---
            if (currentCentroidsTensor && !currentCentroidsTensor.isDisposed) tf.dispose(currentCentroidsTensor); // Dispose old centroids *before* reassignment
            currentCentroidsTensor = tf.keep(nextCentroidsTensor!); // Keep the new ones (assert non-null after successful update)

            // --- Prepare Data for Sending Back ---
            const centroidsArray = await nextCentroidsTensor.array() as number[][];
            const assignmentsArray = await assignmentsTensor.array() as number[];

            // --- Send Step Results ---            
            console.log(`[KMeans Worker] Step ${currentIteration} complete.`);
            postMsg({
                type: 'stepComplete',
                payload: {
                    iteration: currentIteration,
                    centroids: centroidsArray,
                    assignments: assignmentsArray,
                    songIds: songIds
                }
            });

        } catch (stepError: unknown) {
            console.error('[KMeans Worker] Error during K-Means step:', stepError);
            // Dispose any newly created tensors if they exist and aren't disposed
            if (nextCentroidsTensor && !nextCentroidsTensor.isDisposed) tf.dispose(nextCentroidsTensor);
            if (assignmentsTensor && !assignmentsTensor.isDisposed) tf.dispose(assignmentsTensor);

            let errorMessage = 'Unknown error during step';
            if (stepError instanceof Error) {
                errorMessage = stepError.message;
            } else if (typeof stepError === 'string') {
                 errorMessage = stepError;
            }

            postMsg({ type: 'kmeansError', payload: { error: errorMessage, whileDoing: 'step' } });
            // Do not automatically reset, let the main thread decide
        }
        return;
    }

    // --- Assign New Points ---
    if (type === 'assignNewPoints') {
        const { payload } = event.data;
        const { newReducedData, songIds, centroids } = payload as AssignNewPointsPayload;

        console.log(`[KMeans Worker] Assigning ${newReducedData.length} new points to ${centroids.length} clusters...`);

        try {
            // Validate inputs
            if (!newReducedData || newReducedData.length === 0) {
                throw new Error('Received empty or invalid new reduced data.');
            }
            if (!centroids || centroids.length === 0) {
                throw new Error('Received empty or invalid centroids.');
            }
            if (newReducedData.length !== songIds.length) {
                throw new Error('Mismatch between number of data points and song IDs.');
            }

            // Check dimension consistency with enhanced validation
            console.log(`[KMeans Worker] Validating input data format...`);
            console.log(`[KMeans Worker] newReducedData type: ${Array.isArray(newReducedData) ? 'array' : typeof newReducedData}, length: ${Array.isArray(newReducedData) ? newReducedData.length : 'N/A'}`);
            if (newReducedData.length > 0) {
                console.log(`[KMeans Worker] First item type: ${Array.isArray(newReducedData[0]) ? 'array' : typeof newReducedData[0]}, value: ${JSON.stringify(newReducedData[0])}`);
            }
            console.log(`[KMeans Worker] Centroids count: ${centroids.length}, first centroid dimensions: ${centroids[0]?.length || 'N/A'}`);
            
            // Ensure newReducedData is properly formatted as number[][]
            const normalizedData: number[][] = newReducedData.map((item, index) => {
                // Handle scalar values
                if (typeof item === 'number') {
                    console.warn(`[KMeans Worker] Found scalar at index ${index}, wrapping as array`);
                    return [item];
                }
                // Ensure item is an array
                if (!Array.isArray(item)) {
                    console.warn(`[KMeans Worker] Non-array item at index ${index}, attempting conversion`);
                    return [item as number];
                }
                // Validate all elements are numbers
                if (!item.every(el => typeof el === 'number')) {
                    throw new Error(`Invalid data at index ${index}: all elements must be numbers.`);
                }
                return item;
            });
            
            // Validate normalizedData structure
            if (normalizedData.length === 0) {
                throw new Error('Normalized data is empty after processing.');
            }
            
            // Check dimensions of each data point
            const dataDim = normalizedData[0]?.length;
            if (!dataDim || dataDim === 0) {
                throw new Error(`Invalid data dimensions: first data point has ${dataDim || 0} dimensions.`);
            }
            
            // Validate all data points have the same dimensions
            for (let i = 0; i < normalizedData.length; i++) {
                if (!Array.isArray(normalizedData[i])) {
                    throw new Error(`Data point at index ${i} is not an array after normalization.`);
                }
                if (normalizedData[i].length !== dataDim) {
                    throw new Error(`Data point at index ${i} has ${normalizedData[i].length} dimensions, expected ${dataDim}.`);
                }
            }
            
            // Validate centroids
            const centroidDim = centroids[0]?.length;
            if (!centroidDim || centroidDim === 0) {
                throw new Error(`Invalid centroid dimensions: first centroid has ${centroidDim || 0} dimensions.`);
            }
            
            // Validate all centroids have the same dimensions
            for (let i = 0; i < centroids.length; i++) {
                if (!Array.isArray(centroids[i])) {
                    throw new Error(`Centroid at index ${i} is not an array.`);
                }
                if (centroids[i].length !== centroidDim) {
                    throw new Error(`Centroid at index ${i} has ${centroids[i].length} dimensions, expected ${centroidDim}.`);
                }
            }
            
            // Final dimension consistency check
            if (dataDim !== centroidDim) {
                throw new Error(`Dimension mismatch: new data has ${dataDim} dimensions, centroids have ${centroidDim} dimensions. Expected both to have ${centroidDim} dimensions.`);
            }
            
            console.log(`[KMeans Worker] Validation passed. Data dimensions: ${dataDim}, Centroid dimensions: ${centroidDim}`);

            // Create tensors - ensure we flatten correctly
            const flatData = normalizedData.flat();
            if (flatData.length !== normalizedData.length * dataDim) {
                throw new Error(`Data flattening error: expected ${normalizedData.length * dataDim} values, got ${flatData.length}`);
            }
            const newDataTensor = tf.tensor2d(flatData, [normalizedData.length, dataDim]);
            const centroidsTensor = tf.tensor2d(centroids.flat(), [centroids.length, centroidDim]);

            // Calculate assignments using existing function
            const assignmentsTensor = calculateAssignments(newDataTensor, centroidsTensor);
            const assignmentsArray = await assignmentsTensor.array() as number[];

            // Cleanup tensors
            tf.dispose(newDataTensor);
            tf.dispose(centroidsTensor);
            tf.dispose(assignmentsTensor);

            console.log(`[KMeans Worker] Assignment complete. Assigned ${newReducedData.length} points.`);

            postMsg({
                type: 'assignNewPointsComplete',
                payload: {
                    assignments: assignmentsArray,
                    songIds: songIds
                }
            });

        } catch (assignError: unknown) {
            console.error('[KMeans Worker] Error assigning new points:', assignError);
            let errorMessage = 'Unknown error during assignment';
            if (assignError instanceof Error) {
                errorMessage = assignError.message;
            } else if (typeof assignError === 'string') {
                errorMessage = assignError;
            }
            postMsg({ type: 'kmeansError', payload: { error: errorMessage, whileDoing: 'assignment' } });
        }
        return;
    }

    // --- Handle Unknown Message Type --- 
    console.warn('[KMeans Worker] Received unknown message type:', type);
};

// --- Generic Error Handler --- 
const handleWorkerError = (error: unknown) => {
    const errorMessage = (error instanceof Error) ? error.message : (typeof error === 'string' ? error : 'Unknown worker error');
    console.error('[KMeans Worker] Unhandled error:', error);
    // Dispose tensors individually after null checks (Corrected)
    if (datasetTensor && !datasetTensor.isDisposed) tf.dispose(datasetTensor);
    if (currentCentroidsTensor && !currentCentroidsTensor.isDisposed) tf.dispose(currentCentroidsTensor);

    // Reset state variables
    datasetTensor = null;
    currentCentroidsTensor = null;
    isTrainingInitialized = false;
    postMsg({ type: 'kmeansError', payload: { error: `Unhandled worker error: ${errorMessage}` } });
};

self.onerror = handleWorkerError;

// Worker callbacks can overlap at booleanMaskAsync. Finish each update before
// reading its centroids or disposing them for the next command.
let pending = Promise.resolve();
self.onmessage = (event: MessageEvent<WorkerRecvMessageData>) => {
    pending = pending.then(() => handleMessage(event)).catch(handleWorkerError);
    return pending;
};

console.log('[KMeans Worker] Worker setup complete for manual K-Means. Waiting for messages...');
