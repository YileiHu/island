import IslandHorizon from "./IslandHorizon";
import Spinner from "./Spinner";
import { useT } from "../i18n";

interface Props {
  fadeOut: boolean;
}

export default function SplashScreen({ fadeOut }: Props) {
  const { t } = useT();
  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-base transition-opacity duration-200 ${
        fadeOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div role="status" className="-mt-10 flex flex-col items-center">
        <IslandHorizon className="mb-5 w-80" />
        <h1 className="pl-[0.28em] font-serif text-4xl tracking-[0.28em] text-primary">
          ISLAND
        </h1>
        <p className="mt-3 text-caption tracking-widest text-tertiary">{t["splash.tagline"]}</p>
        <Spinner size={16} className="mt-8 text-muted motion-reduce:hidden" />
      </div>
    </div>
  );
}
