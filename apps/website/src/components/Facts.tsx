import shared from "../styles/shared.module.css";
import styles from "./Facts.module.css";

export function Facts({
  title,
  facts,
}: {
  title: string;
  facts: ReadonlyArray<{ name: string; detail: string }>;
}) {
  return (
    <section className={`${shared.wrap} ${shared.section} ${styles.facts}`}>
      <h2>{title}</h2>
      <dl>
        {facts.map(({ name, detail }) => (
          <div key={name} className={styles.fact}>
            <dt className={styles.name}>{name}</dt>
            <dd className={styles.detail}>{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
