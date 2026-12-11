import { Link, type LinkProps } from 'react-router-dom';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';

const base =
  'inline-flex items-center justify-center gap-2.5 min-h-12 rounded-full font-semibold transition-[transform,box-shadow,background-color,border-color,color] duration-300 ease-out disabled:cursor-not-allowed disabled:opacity-50 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-px motion-safe:active:scale-[.98]';

const variants: Record<Variant, string> = {
  primary: 'border border-accent bg-accent text-accent-fg shadow-clay hover:shadow-[0_16px_34px_-12px_rgb(var(--accent)/0.85)]',
  secondary: 'border-[1.5px] border-fg/80 bg-transparent text-fg hover:bg-fg hover:text-bg',
  ghost: 'text-muted hover:bg-accent/[0.08] hover:text-fg',
};

const sizes = 'px-7 py-3 text-base';

interface CommonProps {
  variant?: Variant;
  children: ReactNode;
  className?: string;
}

type ButtonProps = CommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { to?: undefined };
type LinkButtonProps = CommonProps & Omit<LinkProps, 'to' | 'className' | 'children'> & { to: string; disabled?: false };

export default function Button(props: ButtonProps | LinkButtonProps) {
  const { variant = 'primary', className = '', children } = props;
  const classes = `${base} ${sizes} ${variants[variant]} ${className}`;

  if ('to' in props && props.to !== undefined) {
    const { variant: _v, className: _c, children: _ch, disabled: _d, ...linkProps } = props as LinkButtonProps;
    return (
      <Link {...linkProps} className={classes}>
        {children}
      </Link>
    );
  }

  const { variant: _v, className: _c, children: _ch, ...rest } = props as ButtonProps;
  return (
    <button type="button" {...rest} className={classes}>
      {children}
    </button>
  );
}
