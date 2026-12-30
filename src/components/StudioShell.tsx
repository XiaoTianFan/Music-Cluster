import "augmented-ui/augmented-ui.min.css";
import MobileLayoutWrapper from "@/components/MobileLayoutWrapper";
export default function StudioShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="fixed top-0 left-0 w-full h-full -z-20 bg-black">
      <div className="fixed top-0 left-0 w-full h-full -z-15">
        <MobileLayoutWrapper>{children}</MobileLayoutWrapper>
      </div>
    </div>
  );
}
