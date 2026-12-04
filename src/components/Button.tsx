import { Link, type LinkProps } from 'react-router-dom';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';

const base =
  'inline-flex items-center justify-center gap-2 min-h-12 rounded-xl font-semibold transition duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-50';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg shadow-lg shadow-accent/20 hover:brightness-110 hover:shadow-accent/25',
  secondary: 'border border-border bg-surface text-fg hover:border-accent/60 hover:text-accent',
  ghost: 'text-muted hover:text-fg',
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
