import { Outlet } from "react-router";
import styles from "./Colegio.module.css";

/** Etapa 24: the Colegio pages share a calmer, larger type (Colegio.module.css). */
export function ColegioLayout() {
  return (
    <div className={styles.colegio}>
      <Outlet />
    </div>
  );
}
