import { FiArrowUpRight } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { getPublicAssetUrl } from '../../utils/publicAssetUrl';
import styles from './Lab.module.css';

export default function Lab() {
  const { t } = useTranslation();

  return (
    <section id="lab" className={styles.lab}>
      <h2 className={styles.sectionTitle}>{t('lab.title')}</h2>
      <article className={styles.card}>
        <div className={styles.content}>
          <h3 className={styles.projectTitle}>{t('lab.rimFitment.title')}</h3>
          <p className={styles.description}>{t('lab.rimFitment.description')}</p>
          <ul className={styles.technologies} role="list">
            <li>Next.js</li>
            <li>Three.js</li>
            <li>React Three Fiber</li>
          </ul>
          <a
            className={styles.demoLink}
            href="https://rim-fitment-visualizer.vercel.app/explore"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('lab.rimFitment.demo')}
            <FiArrowUpRight aria-hidden="true" />
          </a>
        </div>
        <img
          className={styles.preview}
          src={getPublicAssetUrl('lab/rim-fitment-visualizer.webp?v=20261210')}
          alt={t('lab.rimFitment.imageAlt')}
          width={1676}
          height={938}
          loading="lazy"
          decoding="async"
        />
      </article>
    </section>
  );
}
