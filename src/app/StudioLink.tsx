import Link from "next/link";
import { ArrowUpRightIcon } from "@heroicons/react/24/outline";

type Props = { href: "/cluster" | "/ann"; primary?: boolean };

// CSS selects exactly one control, including on the first server paint and
// during rotation. The portrait control cannot navigate or receive focus.
export default function StudioLink({ href, primary }: Props) {
  const style = primary ? "primary" : "ghost";
  const description = primary ? "rotate-main" : "rotate-" + href.slice(1);
  const label = (
    <>
      Open studio <ArrowUpRightIcon />
    </>
  );
  return (
    <>
      <Link
        className={style + " studioLink"}
        prefetch={false}
        href={href}
        title={
          href === "/cluster"
            ? "Open Cluster Studio"
            : "Open Neural Network Studio"
        }
      >
        {label}
      </Link>
      <button
        className={style + " studioUnavailable"}
        type="button"
        disabled
        aria-describedby={description}
      >
        {label}
      </button>
      {!primary && (
        <small id={description} className="rotateNote">
          Landscape only
        </small>
      )}
    </>
  );
}
