import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva("", {
  variants: { variant: { default: "primary", outline: "quiet" } },
  defaultVariants: { variant: "default" },
});

export function Button({ className, variant, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button data-slot="button" className={buttonVariants({ variant, className })} {...props} />;
}
