import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

export const CONTROL_CLASSES =
  "field-inset border rounded-control px-3 py-2 text-body placeholder-muted focus:outline-none transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {}

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className = "", title, ...props },
  ref,
) {
  return <input ref={ref} data-tooltip={title} className={`${CONTROL_CLASSES} ${className}`} {...props} />;
});

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className = "", title, ...props },
  ref,
) {
  return <textarea ref={ref} data-tooltip={title} className={`${CONTROL_CLASSES} leading-relaxed ${className}`} {...props} />;
});

export default Input;
