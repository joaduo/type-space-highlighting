// ============================================================================
// TYPE SPACE HIGHLIGHT — VISUAL SHOWCASE (.tsx)
// ----------------------------------------------------------------------------
// Not compiled — visual QA only. Illustrative React-style code: open this
// file and check which regions get the type-space background.
// NOTE: in .tsx, `<T>expr` angle-bracket assertions are parsed as JSX, so
// only `as` casts are shown here.
// ============================================================================

// Props interface — fully highlighted
interface ButtonProps {
  label: string;
  onClick: (event: MouseEvent) => void;
  variant?: "primary" | "secondary";
  disabled?: boolean;
}

// Generic component signature — type params + annotations highlighted
function Button<T extends { id: string }>({
  label,
  onClick,
  variant = "primary",
  disabled = false,
}: ButtonProps & { meta: T }): JSX.Element {
  const handleClick = (event: MouseEvent): void => {
    if (!disabled) onClick(event);
  };

  const cls = `btn btn-${variant}` as const; // `as const` highlighted
  const el = <button className={cls} onClick={handleClick}>{label}</button>;

  return el;
}

// Hook-style function with typed return
function useCounter(initial: number = 0): [number, (step?: number) => void] {
  //                       ^^^^^^^^     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  let count = initial;
  const increment = (step: number = 1): void => {
    count += step;
  };
  return [count, increment];
}

// satisfies on a config object
const theme = {
  colors: { primary: "#4f8ef7", danger: "#e5534b" },
  spacing: 8,
} satisfies Record<string, unknown>;

// Type predicate return type
function isString(value: unknown): value is string {
  return typeof value === "string";
}

// Render usage — JSX itself is runtime, types inside expressions tint
export function Demo(): JSX.Element {
  const [count, inc] = useCounter(0);
  return (
    <div>
      <Button
        label={`Count: ${count}`}
        onClick={() => inc()}
        meta={{ id: "btn-1" }}
      />
      {isString(theme.colors.primary) && <span>ok</span>}
    </div>
  );
}
