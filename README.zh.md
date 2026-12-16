<div align="center">

<img src="app-icon.svg" width="96" alt="Folder Explorer 图标">

# Folder Explorer（简体中文版）

**把手机风格的大文件夹带到 Windows 11 桌面。**<br>
将一个图标拖到另一个图标上即可创建分组，无需移动磁盘上的任何真实文件。

[**下载最新版本**](https://github.com/CartQwQ/folder-explorer/releases/latest) · [核心特性](#核心特性) · [卸载与恢复桌面](#卸载与恢复桌面) · [从源码构建](#从源码构建) · [English](README.md) · [Türkçe](README.tr.md)

[![Latest release](https://img.shields.io/github/v/release/CartQwQ/folder-explorer)](https://github.com/CartQwQ/folder-explorer/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/CartQwQ/folder-explorer/total)](https://github.com/CartQwQ/folder-explorer/releases)
![Windows 11 x64](https://img.shields.io/badge/Windows%2011-x64-0078D4)
[![CI](https://github.com/CartQwQ/folder-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/CartQwQ/folder-explorer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

<img src="docs/media/promo.gif" width="800" alt="功能演示动图：拖放图标创建分组并像手机文件夹一样展开">

</div>

> 本仓库基于上游 [Cafunw/folder-explorer](https://github.com/Cafunw/folder-explorer) 维护简体中文完整版，参照 Windows 11 官方简体中文 MUI 术语完成前端界面、设置搜索、托盘菜单、右键新建菜单、Rust 后端提示及 NSIS 安装程序本地化。

Folder Explorer 会在你的壁纸上方绘制独立的虚拟桌面层，并在运行时自动隐藏 Windows 原生桌面图标。分组、桌面栅栏和标题信息只保存在布局文件中，不会改动硬盘上的任何真实目录；退出程序后即可立即恢复 Windows 原生桌面。

## 下载安装

1. 前往 [Releases 页面](https://github.com/CartQwQ/folder-explorer/releases/latest) 下载 **`Folder.Explorer_<version>_x64-setup.exe`** 并运行。仅安装到当前用户目录，无需管理员权限。安装向导支持**简体中文**、**English** 和 **Türkçe**，软件将自动使用安装时选择的语言（随时可在 *设置 ▸ 外观 ▸ 语言* 中切换）。
2. 由于安装包暂未购买商业代码签名证书，Windows 可能会提示 *“Windows 已保护你的电脑”*，点击 **更多信息 → 仍要运行** 即可。每个版本均附带安装包 SHA-256 校验值，你也可以随时[从源码自行构建](#从源码构建)。

系统要求：Windows 11 (x64)，依赖系统内置的 WebView2。后续新版本支持在应用内直接检查并签名验证更新。

## 核心特性

- **拖放分组与嵌套文件夹**：拖放图标即可成组，支持分组内继续嵌套分组，每个分组可单独设置名称、配色、背景与预览网格样式（2×2 / 3×3 / 堆栈 / 面板 / 选项卡）。
- **零侵入虚拟组织**：所有分组均为虚拟组织，不会移动真实文件；重命名、删除（移至回收站）、`Ctrl+Z` 撤销等均直接作用于真实文件系统并可安全回退。
- **桌面栅栏、标题与分隔线**：支持常驻展开的桌面栅栏（类似 Fences）以及分区标题、分隔线。
- **自动分组与实时文件夹**：
  - **智能分组**：按扩展名、名称、类型或时间自动归集桌面项目。
  - **实时文件夹**：直接映射磁盘上的真实文件夹（如“下载”）并实时同步。
  - **最常使用**：统计并展示你最常打开的项目。
  - **临时分组**：自动标记超过指定天数的项目并归档清理。
- **原生 Windows 右键菜单**：支持完整调用文件资源管理器上下文菜单（含“显示更多选项”与“新建 ▸”），并在系统桌面右键“新建 ▸”菜单中集成“新建分组”（可关闭）。
- **快速搜索与命令面板**：在桌面上直接打字即可搜索应用、桌面项目、Windows 索引文件、Windows 系统设置页面、计算器与网页搜索；`Ctrl+Shift+P` 打开命令面板，`空格键` 触发快速查看。
- **外观定制与安全锁定**：内置主题预设、浅色/深色模式、图标底板与图标包、按页/昼夜切换壁纸、壁纸取色，以及通过 Windows Hello 或 PIN 锁定分组内容。

## 常用操作与快捷键

| 操作 | 方式 |
|---|---|
| 创建分组 | 将一个图标拖放到另一个图标中央 |
| 打开 / 返回分组 | 单击打开；`Esc` 返回上一级 |
| 重命名 | 选中后按 `F2`，或点击分组标题 |
| 删除 | `Delete`（移至回收站；删除分组不会删除里面的真实文件）；`Shift+Delete` 永久删除 |
| 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y` |
| 搜索 | 在桌面上直接输入文字 |
| 命令面板 | `Ctrl+Shift+P`，或在搜索框输入 `>` |
| 快速查看 | 选中图标按 `空格键`，`←` `→` 切换项目 |
| 编辑图标（抖动模式） | 长按图标，或在托盘菜单中点击 *编辑图标* |
| 调整图标大小 | `Ctrl + 鼠标滚轮` |
| 用指定应用打开文件 | 将文件拖放到应用图标上（按住 `Shift` 拖放则改为创建分组） |
| 新建分组 | `Ctrl+Shift+N`，或在桌面右键 *新建 ▸ 新建分组* |

## 卸载与恢复桌面

- **退出应用**：右键系统托盘图标选择 *退出*，Windows 原生桌面图标会立即恢复。
- **卸载软件**：在 Windows *设置 ▸ 应用 ▸ 安装的应用* 中卸载；如需一并清除布局、设置和备份，请勾选删除应用数据（`%APPDATA%\Folder Explorer`）。
- **异常退出后桌面图标未恢复**：右键托盘图标选择 *显示 Windows 桌面图标*，或在安装目录运行 `folder-explorer.exe --show-icons`。

## 从源码构建

需要 Node.js、Rust（stable，MSVC 工具链）以及 WebView2（Windows 11 已自带）：

```bash
npm install
npm run tauri dev
npm run tauri build
```

检查命令：`npm test`、`npm run typecheck`、`npm run lint`，以及在 `src-tauri/` 下执行 `cargo test --lib` 和 `cargo clippy`。

## 许可证

[MIT](LICENSE)
