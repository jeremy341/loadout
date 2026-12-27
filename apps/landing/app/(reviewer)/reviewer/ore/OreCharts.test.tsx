import { expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

let drawn: { series: { values: number[] }[]; tips: { value: string; rows?: { value: string }[] }[] } | undefined;
mock.module("../program-stats/charts", () => ({
  TrendChart: (props: NonNullable<typeof drawn>) => {
    drawn = props;
    return null;
  },
}));
const { OreCharts } = await import("./OreCharts");

test("a negative period is drawn at 0 and its tip keeps the true figure", () => {
  const filters = { q: "", personId: "", kind: null, status: null, from: "", to: "", page: 1 };
  renderToStaticMarkup(<OreCharts filters={filters} points={[{ from: "2026-03-01", to: "2026-03-01", given: -5, spent: -2 }]} kinds={[]} />);
  expect(drawn!.series.map((series) => series.values)).toEqual([[0], [0]]);
  expect(drawn!.tips[0]!.value).toContain("−5");
});
