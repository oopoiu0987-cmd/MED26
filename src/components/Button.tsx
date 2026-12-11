import { Link, type LinkProps } from 'react-router-dom';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';

const base =
  'relative inline-flex items-center justify-center gap-2 min-h-12 overflow-hidden rounded-2xl font-semibold transition-[transform,box-shadow,background-color,border-color,color] duration-300 ease-out disabled:cursor-not-allowed disabled:opacity-50 motion-safe:hover:-translate-y-1 motion-safe:active:translate-y-0';

const variants: Record<Variant, string> = {
  primary: 'border border-accent/80 bg-gradient-to-br from-accent via-accent to-secondary text-accent-fg shadow-[0_12px_30px_rgb(var(--accent)/.22),inset_0_1px_0_rgb(255_255_255/.28)] hover:shadow-[0_18px_42px_rgb(var(--accent)/.32),inset_0_1px_0_rgb(255_255_255/.35)]',
  secondary: 'border border-accent/30 bg-surface/75 text-fg shadow-[0_8px_24px_rgb(var(--fg)/.08),inset_0_1px_0_rgb(255_255_255/.18)] backdrop-blur-md hover:border-accent/70 hover:bg-accent/10 hover:text-accent hover:shadow-[0_14px_34px_rgb(var(--accent)/.16)]',
  ghost: 'text-muted hover:bg-accent/10 hover:text-accent',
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
