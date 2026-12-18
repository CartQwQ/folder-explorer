import { describe, expect, it } from "vitest";
import { best, fold } from "./match";

const names = ["网易云音乐", "微信", "QQ音乐", "Visual Studio Code", "WX", "文档助手"];
const find = (q: string) => best(names, fold(q), (s) => s);

describe("桌面和组内搜索", () => {
  it("容许英文跳字，连续与完整命中排在前面", () => {
    expect(best(["Visual Studio Code","vscode","vscde"],"vscde",s=>s)).toEqual(["vscde","vscode","Visual Studio Code"]);
    expect(find("vcds")).toEqual([]);
  });
  it("支持全拼、多音字、拼音首字母及中英混合名称", () => {
    expect(find("weixin")).toEqual(["微信"]);
    expect(find("WYYYy")).toEqual(["网易云音乐"]);
    expect(find("yinyue")).toEqual(["网易云音乐", "QQ音乐"]);
    expect(find("qqyy")).toEqual(["QQ音乐"]);
    expect(find("云 yinyue")).toEqual(["网易云音乐"]);
    expect(find("eixi")).toEqual([]);
  });

  it("优先显示原名，同分保留组内顺序，空搜索恢复原序", () => {
    expect(find("ＷＸ")).toEqual(["WX", "微信"]);
    expect(find("yy")).toEqual(["网易云音乐", "QQ音乐"]);
    expect(find("")).toEqual(names);
  });

  it("兼容英文缩写、分词、重音和索引已命中的文件", () => {
    expect(find("vsc")).toEqual(["Visual Studio Code"]);
    expect(find("code vísual")).toEqual(["Visual Studio Code"]);
    expect(find("visual 微信")).toEqual([]);
    expect(best(["文件", "İstanbul"], "istanbul", (s) => s, 2, true)).toEqual(["İstanbul", "文件"]);
  });
});
