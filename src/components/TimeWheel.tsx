import { useEffect, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { two, type Clock } from "../../shared/date";

import { useI18n } from "../i18n";

const hours = Array.from({ length: 12 }, (_, i) => String(i + 1));
const hours24 = Array.from({ length: 24 }, (_, i) => two(i));
const minutes = Array.from({ length: 60 }, (_, i) => two(i));
const period = ["am", "pm"];

type ColumnProps = { label: string; items: string[]; index: number; select: (n: number) => void };

function Column({ label, items, index, select }: ColumnProps) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const loop = items.length > 2;
  const count = items.length;
  const middle = loop ? count : 0;
  const position = useRef(index + middle);

  function jump(i: number) {
    const wheel = ref.current;
    if (!wheel || !wheel.firstElementChild) return;
    position.current = i;
    wheel.scrollTop = i * wheel.firstElementChild.getBoundingClientRect().height;
  }

  // Native scroll and snap keep touch momentum independent of React renders.
  useLayoutEffect(() => {
    const wheel = ref.current!;
    const observer = new ResizeObserver(() => jump(position.current));
    observer.observe(wheel);
    jump(position.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  function move(i: number) {
    const next = loop ? (i + count) % count : Math.min(count - 1, Math.max(0, i));
    jump(middle + next);
    select(next);
  }

  return (
    <div
      ref={ref}
      className="wheel-column"
      tabIndex={0}
      role="spinbutton"
      aria-label={label}
      aria-valuenow={index + (items === hours ? 1 : 0)}
      aria-valuetext={items[index]}
      aria-valuemin={items === hours ? 1 : 0}
      aria-valuemax={count - (items === hours ? 0 : 1)}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowRight") move(index + 1);
        else if (event.key === "ArrowUp" || event.key === "ArrowLeft") move(index - 1);
        else if (event.key === "Home") move(0);
        else if (event.key === "End") move(count - 1);
        else return;
        event.preventDefault();
      }}
      onScroll={(event) => {
        const wheel = event.currentTarget;
        const height = wheel.firstElementChild!.getBoundingClientRect().height;
        const i = Math.max(
          0,
          Math.min((loop ? 3 : 1) * count - 1, Math.round(wheel.scrollTop / height)),
        );
        if (position.current === i) return;
        position.current = i;
        select(i % count);
        clearTimeout(timer.current);
        if (loop && (i < count || i >= 2 * count))
          timer.current = window.setTimeout(() => jump(middle + (position.current % count)), 200);
      }}
    >
      {Array.from({ length: (loop ? 3 : 1) * count }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          data-current={i % count === index}
          onClick={() => move(i % count)}
        >
          {items[i % count]}
        </span>
      ))}
    </div>
  );
}

export function TimeWheel({
  clock,
  update,
}: {
  clock: Clock;
  update: Dispatch<SetStateAction<Clock>>;
}) {
  // Two columns can scroll in one animation frame. Merge each change into
  // the latest selection, including a simultaneous change of AM or PM.
  const { t, hour12 } = useI18n();
  const hour = clock.hour % 12 || 12;
  const half = clock.hour >= 12 ? 1 : 0;
  return (
    <div className="time-wheel" data-hour12={hour12} role="group" aria-label={t.time}>
      <Column
        key={hour12 ? 12 : 24}
        label={t.hour}
        items={hour12 ? hours : hours24}
        index={hour12 ? hour - 1 : clock.hour}
        select={(i) =>
          update((current) => ({
            ...current,
            hour: hour12 ? ((i + 1) % 12) + (current.hour >= 12 ? 12 : 0) : i,
          }))
        }
      />
      <span className="time-colon" aria-hidden="true">
        :
      </span>
      <Column
        label={t.minute}
        items={minutes}
        index={clock.minute}
        select={(minute) => update((current) => ({ ...current, minute }))}
      />
      {hour12 && (
        <Column
          label={t.period}
          items={period}
          index={half}
          select={(i) => update((current) => ({ ...current, hour: (current.hour % 12) + i * 12 }))}
        />
      )}
    </div>
  );
}
