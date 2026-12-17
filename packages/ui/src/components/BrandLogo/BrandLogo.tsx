import type { ImgHTMLAttributes } from 'react';
import logo from '../../assets/logo-nc.png';
import styles from './BrandLogo.module.css';

export type BrandLogoSize = 'sm' | 'md' | 'lg';

export type BrandLogoProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'alt' | 'src'> & {
  size?: BrandLogoSize;
  alt?: string;
  decorative?: boolean;
};

export function BrandLogo({
  size = 'md',
  className,
  alt = 'NC Utility',
  decorative = false,
  ...props
}: BrandLogoProps) {
  const classes = [styles.logo, styles[size], className].filter(Boolean).join(' ');

  return (
    <img
      {...props}
      src={logo}
      className={classes}
      alt={decorative ? '' : alt}
      aria-hidden={decorative ? true : undefined}
      draggable={false}
      decoding="async"
    />
  );
}
