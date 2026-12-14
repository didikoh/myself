import { FiArrowUpRight, FiGithub } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import pixelGridStudioIcon from '../../assets/pixel-grid-studio.png';
import { getPublicAssetUrl } from '../../utils/publicAssetUrl';
import styles from './Lab.module.css';

const labProjects = [
  {
    id: 'rimFitment',
    technologies: ['Next.js', 'Three.js', 'React Three Fiber'],
    href: 'https://rim-fitment-visualizer.vercel.app/explore',
    LinkIcon: FiArrowUpRight,
    image: {
      src: getPublicAssetUrl('lab/rim-fitment-visualizer.webp?v=20261210'),
      width: 1676,
      height: 938,
    },
  },
  {
    id: 'pixelGridStudio',
    technologies: ['Tauri', 'React', 'TypeScript'],
    href: 'https://github.com/didikoh/text-to-pixel-grid-editor',
    LinkIcon: FiGithub,
    image: { src: pixelGridStudioIcon, width: 256, height: 256, isLogo: true },
  },
];

export default function Lab() {
  const { t } = useTranslation();

  return (
    <section id="lab" className={styles.lab}>
      <h2 className={styles.sectionTitle}>{t('lab.title')}</h2>
      <div className={styles.cards}>
        {labProjects.map(({ id, technologies, href, LinkIcon, image }) => (
          <article key={id} className={styles.card}>
            <img
              className={image.isLogo ? `${styles.preview} ${styles.logoPreview}` : styles.preview}
              src={image.src}
              alt={image.isLogo ? '' : t(`lab.${id}.imageAlt`)}
              width={image.width}
              height={image.height}
              loading="lazy"
              decoding="async"
            />
            <div className={styles.content}>
              <h3 className={styles.projectTitle}>{t(`lab.${id}.title`)}</h3>
              <p className={styles.description}>{t(`lab.${id}.description`)}</p>
              <ul className={styles.technologies} role="list">
                {technologies.map(technology => <li key={technology}>{technology}</li>)}
              </ul>
              <a
                className={styles.projectLink}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t(`lab.${id}.linkLabel`)}
                <LinkIcon aria-hidden="true" />
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
