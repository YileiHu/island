import { forwardRef, type InputHTMLAttributes } from "react";
import { Search, type LucideIcon } from "lucide-react";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  value: string;
  onChange: (v: string) => void;
  icon?: LucideIcon;
  wrapperClassName?: string;
}

const SearchInput = forwardRef<HTMLInputElement, Props>(({ value, onChange, icon: Icon = Search, wrapperClassName = "", title, ...rest }, ref) => (
  <div className={`group/search relative ${wrapperClassName}`}>
    <Icon size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted transition-colors group-focus-within/search:text-[var(--accent-text)]" />
    <input
      ref={ref}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="field-inset w-full border rounded-pill pl-8 pr-3 py-1 text-body placeholder-muted focus:outline-none transition-colors"
      data-tooltip={title}
      {...rest}
    />
  </div>
));

SearchInput.displayName = "SearchInput";

export default SearchInput;
