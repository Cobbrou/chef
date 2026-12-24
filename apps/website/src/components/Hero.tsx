import appDesktopSmall from "../assets/app/desktop-small.webp";
import appDesktop from "../assets/app/desktop.webp";
import appPhone from "../assets/app/phone.webp";
import { repository } from "../lib/links";
import { ButtonLink } from "./ButtonLink";
import { Downloads, PlatformNote } from "./Downloads";
import { GitHubIcon } from "./GitHubIcon";

import shared from "../styles/shared.module.css";
import styles from "./Hero.module.css";

export function Hero() {
  return (
    <section>
      <div className={`${shared.wrap} ${styles.intro}`}>
        <h1 className={styles.title}>
          Cook up <span className={styles.secondLine}>your next feature</span>
        </h1>
        <p className={`${shared.lead} ${styles.lead}`}>
          Chef is a desktop app for building software with coding agents. Ask for a feature, follow
          the work and review every change.
        </p>
        <div>
          <div className={shared.actions}>
            <Downloads tone="ink" />
            <ButtonLink href={repository} tone="outline" icon={<GitHubIcon />}>
              View on GitHub
            </ButtonLink>
          </div>
          <p className={`${shared.note} ${styles.note}`}>
            <PlatformNote
              notes={{
                macos: "Needs Apple silicon.",
                windows: "Needs Windows 10 or later on x86-64.",
                linux: "Needs x86-64.",
              }}
            />
          </p>
        </div>
      </div>
      <div className={styles.sky}>
        <div className={`${shared.dots} ${styles.wallpaper}`} />
        <div className={styles.window}>
          <span className={styles.lights} aria-hidden="true">
            <i className={styles.light} />
            <i className={styles.light} />
            <i className={styles.light} />
          </span>
          <picture>
            <source media="(max-width: 760px)" srcSet={appPhone} width="1040" height="1446" />
            <img
              className={styles.capture}
              src={appDesktop}
              srcSet={`${appDesktopSmall} 1264w, ${appDesktop} 2560w`}
              sizes="(min-width: 1440px) 1264px, 90vw"
              width="2560"
              height="1720"
              alt="Chef with a conversation where an agent built a feature, next to the list of agents and missions"
              fetchPriority="high"
            />
          </picture>
        </div>
      </div>
    </section>
  );
}
