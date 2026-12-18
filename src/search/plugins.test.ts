import { expect, it } from "vitest";
import { queryPlugin } from "./plugins";

it("只在关键词匹配时提供可复制的换算结果", () => {
  expect(queryPlugin("unit 1.5 GiB to MiB")?.value).toBe("1536 MiB");
  expect(queryPlugin("unit 3600 ms to s")?.value).toBe("3.6 s");
  expect(queryPlugin("unit 1 GiB to s")).toBeNull();
  expect(queryPlugin("unity hub")).toBeNull();
});

it("节拍时长和 Unix 时间戳", () => {
  expect(queryPlugin("bpm 150")?.value).toBe("400 ms");
  expect(queryPlugin("bpm 0")).toBeNull();
  expect(queryPlugin("time 1700000000")?.value).toBe("2023-11-14T22:13:20.000Z");
});
