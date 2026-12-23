import type { ReactNode } from "react";

import styles from "./ButtonLink.module.css";

export function ButtonLink({
  href,
  tone = "ink",
  icon,
  children,
}: {
  href: string;
  tone?: "ink" | "cotton" | "outline";
  icon?: ReactNode;
  children: string;
}) {
  return (
    <a className={`${styles.button} ${styles[tone]}`} href={href}>
      {icon}
      {children}
    </a>
  );
}
