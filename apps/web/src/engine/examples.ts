import catalog from "../../../../examples/catalog.json";

const files = import.meta.glob<string>("../../../../examples/*.s", {
  eager: true,
  query: "?raw",
  import: "default",
});

export const examples = Object.fromEntries(
  catalog.map((lesson) => [
    lesson.title,
    { ...lesson, source: files["../../../../examples/" + lesson.file + ".s"] },
  ]),
);
