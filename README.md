# 宝可梦图鉴（Pokémon Dex）

一个纯静态的全国图鉴网站：1025 只宝可梦、19 种属性、9 个世代，支持多条件筛选、详情页、进化链、闪光形态、收藏与多只对比。

课程：《低代码开发技术（实践）》网页优化练习
配套方案：`精灵宝可梦图鉴网页端优化设计方案.docx`

## 功能与优化点

| 优化方向 | 实现 |
| --- | --- |
| 性能 | 精灵图全部本地化、`loading="lazy"` 懒加载；列表分批渲染（每批 60 张）；索引 194 KB 一次加载，详情数据随页面内联，打开详情不再发请求 |
| 检索 | 名称／英文名／编号容错搜索 + 输入联想；世代、属性（可多选，按"与"叠加）、种族值区间、传说／幻兽组合筛选 |
| 数据呈现 | 六项种族值条形图、特性（含隐藏特性）、可点击的进化链图谱、基础信息卡片 |
| 视觉交互 | 18 种属性固定配色、亮/暗主题一键切换、卡片悬停微动效、闪光形态切换、返回列表恢复滚动位置 |
| 移动端 | 弹性网格、移动端筛选抽屉、触摸目标 ≥ 38 px、图片固定宽度不撑破页面 |
| 无障碍 | 跳过导航链接、图片 alt 文案、键盘全流程可操作、`aria-pressed`／`aria-live`／焦点样式、对比度 ≥ 4.5:1 |
| SEO | 每只宝可梦独立静态页，独立 title／description／Open Graph／JSON-LD，另附 sitemap.xml 与 robots.txt |
| 拓展 | 收藏夹（localStorage）、最多 4 只并排对比、上一只／下一只翻页 |

## 目录结构

```
pokemon-dex/
├── index.html                 # 图鉴首页（列表 + 筛选 + 对比抽屉）
├── p/                         # 1025 个宝可梦详情页（由脚本生成，勿手改）
├── css/style.css
├── js/
│   ├── common.js              # 主题、收藏、对比、索引缓存
│   ├── list.js                # 列表、筛选、搜索联想
│   └── detail.js              # 详情页渲染
├── data/
│   ├── index.json             # 列表用精简索引
│   └── pokemon-full.json      # 生成详情页用的完整数据
├── assets/
│   ├── sprites/               # 普通形态精灵图（96×96）
│   ├── sprites/shiny/         # 闪光形态精灵图
│   └── favicon.svg
├── tools/gen_pages.py         # 由数据生成详情页、sitemap、robots
├── sitemap.xml
└── robots.txt
```

## 本地运行

静态站点，直接双击 `index.html` 也能看，但 `index.json` 走 `fetch`，部分浏览器会拦截 `file://` 请求，建议起一个本地服务：

```bash
cd pokemon-dex
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080
```

## 部署

**GitHub Pages**（推荐，零成本）

1. 仓库 Settings → Pages → Source 选 `Deploy from a branch`，分支 `main`，目录 `/ (root)`；
2. 访问 `https://用户名.github.io/pokemon-dex/`；
3. 拿到正式地址后重新生成带绝对路径的 SEO 文件：

```bash
python3 tools/gen_pages.py --base https://用户名.github.io/pokemon-dex
```

**Vercel**：导入仓库，Framework 选 `Other`，无需构建命令，直接 Deploy。

## 数据与素材来源

- 宝可梦数据：PokeAPI 数据集（https://github.com/PokeAPI/pokeapi），字段含中英文名、属性、种族值、特性、进化关系；
- 精灵图：PokeAPI/sprites（https://github.com/PokeAPI/sprites）；
- 详情页优先请求官方美术图（PokeAPI/sprites 仓库），超时或失败时回落到本地 96×96 精灵图。

## 版权说明

宝可梦及相关名称、形象的版权归任天堂、Game Freak、The Pokémon Company 所有。本项目仅用于课程学习与个人练习，不用于任何商业用途；如公开部署，请在页脚保留出处说明，并优先替换为社区授权素材或自绘资源。

## 重新生成

```bash
python3 tools/gen_pages.py                    # 仅重建详情页
python3 tools/gen_pages.py --base https://…  # 同时重建 sitemap.xml / robots.txt
```
