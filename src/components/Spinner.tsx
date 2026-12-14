import { Loader2 } from "lucide-react";

interface SpinnerProps {
  size?: number;
  className?: string;
}

export default function Spinner({ size = 14, className = "" }: SpinnerProps) {
  return <Loader2 size={size} className={`animate-spin motion-reduce:animate-none ${className}`} style={{ animationDuration: "0.9s" }} />;
}
