import styles from "./Lockup.module.css";

export function Lockup({ light = false }: { light?: boolean }) {
  return (
    <span className={styles.lockup}>
      <img
        className={light ? styles.light : undefined}
        src="/favicon.svg"
        width="43"
        height="43"
        alt=""
      />
      chef.
    </span>
  );
}
