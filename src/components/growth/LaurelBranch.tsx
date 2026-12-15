export default function LaurelBranch({ mirror = false }: { mirror?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 44 80" className={`h-20 w-11 min-w-0 fill-current opacity-75 ${mirror ? "-scale-x-100" : ""}`}>
      <path d="M41 74Q5 54 12 17" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M12 21Q7 13 17 3Q18 13 12 21Z" />
      {["translate(11 33)", "translate(15 47) rotate(-16)", "translate(23 60) rotate(-33)", "translate(35 70) rotate(-49)"].map((position) => (
        <g key={position} transform={position}>
          <path d="M0 0Q-10 -4 -10 -16Q-2 -11 0 0Z" />
          <path d="M0 0Q1 -10 10 -15Q9 -5 0 0Z" opacity=".7" />
        </g>
      ))}
    </svg>
  );
}
