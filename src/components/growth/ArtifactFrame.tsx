import type { ReactNode } from "react";
import desk from "../Desk.module.css";
import styles from "./ArtifactAlbum.module.css";

export default function ArtifactFrame({ children }: { children: ReactNode }) {
  return (
    <div className={`${desk.stock} ${styles.print}`}>
      <div className={styles.exposure}>{children}</div>
      {["-left-px -top-px", "-right-px -top-px rotate-90", "-bottom-px -right-px rotate-180", "-bottom-px -left-px -rotate-90"].map(position => (
        <span key={position} aria-hidden className={`${styles.corner} ${position}`} />
      ))}
    </div>
  );
}
