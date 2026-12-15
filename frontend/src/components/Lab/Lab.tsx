import { FiArrowUpRight, FiGithub } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import boardGameStudioPreview from '../../assets/ai-board-game-studio.jpg';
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
    image: { src: pixelGridStudioIcon, width: 256, height: 256, className: styles.logoPreview, decorative: true },
  },
  {
    id: 'boardGameStudio',
    technologies: ['Next.js', 'TypeScript', 'Ollama'],
    href: 'https://github.com/didikoh/ai-board-game-studio',
    LinkIcon: FiGithub,
    image: { src: boardGameStudioPreview, width: 1920, height: 945, className: styles.screenshotPreview },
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
              className={image.className ?? styles.preview}
              src={image.src}
              alt={image.decorative ? '' : t(`lab.${id}.imageAlt`)}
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
                aria-label={`${t(`lab.${id}.linkLabel`)} — ${t(`lab.${id}.title`)}`}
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
