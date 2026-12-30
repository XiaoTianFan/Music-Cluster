// hls.js ships its lightweight build without a separate declaration entry.
// The level, load policy and MediaSource APIs are common to both builds.
declare module "hls.js/light" {
  export { default } from "hls.js";
}
