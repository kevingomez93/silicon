import { BookOpen } from "lucide-react";
import { examples } from "../engine/examples";
import { configure, useSim } from "../engine/store";
import { Pop } from "./shared";

export function Lesson() {
  const { example, source, breaks } = useSim();
  const lesson = examples[example];
  const { line, words, registers } = lesson;
  const active = breaks.includes(line);
  const results = Object.entries(registers).map(
    ([reg, value]) => "x" + reg + " = " + value,
  );
  if (words.length)
    results.push("RAM[0…" + (words.length * 4 - 1) + "] = " + words.join(", "));
  return (
    <div className="lesson">
      <Pop
        title="Example guide"
        trigger={
          <>
            <BookOpen /> Guide
          </>
        }
      >
        <strong>{example}</strong>
        <p>
          {lesson.description} {lesson.goal}
        </p>
        <strong>What to watch</strong>
        <p>{lesson.watch}</p>
        <strong>Expected result</strong>
        <p className="expected">{results.join("\n")}</p>
        {source === lesson.source ? (
          <button
            aria-pressed={active}
            onClick={() =>
              configure({
                breaks: active
                  ? breaks.filter((n) => n !== line)
                  : [...breaks, line],
              })
            }
          >
            {active ? "Remove" : "Set"} breakpoint on line {line}
          </button>
        ) : (
          <p>Restore the example to use its suggested breakpoint.</p>
        )}
      </Pop>
    </div>
  );
}
