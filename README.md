# 会员空间平台 · 月度会员通讯邮件

一套可直接发送的单栏 600px HTML 邮件模板：七个可复用栏目模块、两期完整示例（三栏精简期与七栏全量期）、配套纯文本版本、主题行公式与六个示范。

- 邮件实现：表格布局 + 内联 CSS，不依赖外部样式表、脚本或网络字体；
- 七个模块：每个模块是独立 table，可整块删除，也可重复一次（上限 2 块），条目数各有上限；
- 内容边界：示例中的企业、人物、活动、播客均为虚构，不出现真实品牌、电话、邮箱或客户名称；
- 体积：内容最满的一期为 40 KB 左右，距离 100 KB 上限还有约 60 KB 余量。

## 目录结构

    src/
      modules/            七个栏目片段，一个栏目一个文件
      partials/shell.html 单栏 600px 外壳（masthead、模块插槽、页脚）
      issues/             两期示例的数据与内嵌图片
      templates/          build 渲染出的两期完整 HTML（提交到仓库便于评审）
    scripts/
      build.mjs           拼装 HTML、生成纯文本、校验上限、输出字节数
      layout-check.mjs    用真实浏览器量模块高度与间距，验证删除/重复后重排
      screenshots.mjs     渲染 600px 视口截图
      check.mjs           逐条 AC 的静态判定与实测值
      check-negative.mjs  反向对照：证明联系方式/本机路径检查确实会报错
      lib/rules.mjs       构建与检查共用的规则
    artifacts/           纯文本版本、变体 HTML、构建报告
    evidence/             截图与布局实测数据
    subjects.md           主题行公式、六个示范与预览文本写法
    package.json / package-lock.json

## 环境与依赖

- Node.js 20 或更高（本仓库在 Node 26 上验证）；
- 唯一的开发依赖是 Playwright（仅用于截图与布局实测），发送模板本身零依赖。

用锁文件安装（CI 与评审复现用）：

    npm ci --ignore-scripts
    npx playwright install chromium

如果机器已接入团队的共享依赖池，可以不走下载，直接软链现成的 Playwright：

    node "$env:SHARED_DEPS\deps-pool.mjs" link . --apply

两种方式二选一；安装完成后 node_modules 不入库，仓库只保留 package.json 与 package-lock.json。

## 构建与验证（逐条执行）

    node scripts/build.mjs

预期输出（数值随内容增删浮动，以下为本仓库当前实测）：

    [build] issue-light.html bytes=11099 modules=3 text-bytes=940
    [build] issue-full.html bytes=40320 modules=7 text-bytes=3976
    [build] variant issue-full-minus-podcast.html bytes=37234 modules=6
    [build] variant issue-full-repeat-events.html bytes=50705 modules=8
    [build] budget=102400 bytes; largest issue=40320 bytes; remaining=62080 bytes
    [build] PASS: no unresolved tokens, every module within its declared block and item cap

    node scripts/layout-check.mjs

预期输出：三个版式全部 visibleModules 为真、最小模块高度大于 20px、相邻模块最大间距不超过 64px、无横向溢出，末行 PASS；同时写出 evidence/layout-metrics.json。

    node scripts/screenshots.mjs

预期输出：写出 evidence/issue-light.png、evidence/issue-full.png、evidence/issue-full-minus-podcast.png，三张图宽度均为 600px，末行 PASS。

    node scripts/check.mjs

预期输出：逐条打印 PASS/FAIL，最后五行是 AC1–AC4 与 HYGIENE 的判定，末行为 RESULT: ALL 39 CHECKS PASS（退出码 0）。

    node scripts/check-negative.mjs

预期输出：用故意违规的样本串证明联系方式与本机路径扫描会命中，末行 RESULT: NEGATIVE CONTROLS PASS（退出码 0）。

## 七个模块与数量上限

| 模块 | 文件 | 单块条目上限 | 整块重复上限 | 说明 |
| --- | --- | --- | --- | --- |
| 本月导读 | src/modules/01-digest.html | 1 段（≤ 80 字） | 2 | 一段话导读，超出 80 字构建直接失败 |
| 平台新功能 | src/modules/02-features.html | 3 条 | 2 | 每条配 104×70 小图，链接进会员端详情 |
| 活动日历 | src/modules/03-events.html | 6 条 | 2 | 日期块、名称、类型标签、报名按钮 |
| 会员动态 | src/modules/04-members.html | 4 条 | 2 | 仅授权企业署真名，未授权一律匿名 |
| 资源快讯 | src/modules/05-resources.html | 需求 3 + 供给 3 | 2 | 不展示任何联系方式，统一引导到会员端 |
| 创始人播客 | src/modules/06-podcast.html | 1 条 | 2 | 封面图位与收听链接变量 |
| 常见问题入口 | src/modules/07-faq.html | 3 条 | 2 | 底部入口，逐条链到会员端帮助页 |

上限写进 manifest.json 与每个模块根 table 的 data-max-blocks / data-max-items 属性；build 与 check 都按同一份 manifest 判定。数量上限的写法是「单块条目上限 × 整块重复上限」，例如资源快讯最多 2 块、每块 6 条。

## 主题行公式与六个示范

公式：{月份}通讯 · {亮点}｜{行动}（成品 ≤ 25 字，含标点与空格；骨架固定 6 字 + 月份 1–3 字，亮点与行动各 ≤ 9 字）

1. 12月通讯 · 需求对接台上线｜报名本月活动
2. 12月通讯 · 六场活动开放报名｜会员端见
3. 1月通讯 · 年度资料卡开放更新｜先补三件事
4. 2月通讯 · 春季活动日历已排定｜按行业筛选
5. 3月通讯 · 资源对接新增回访记录｜看撮合进度
6. 4月通讯 · 会员动态开放授权展示｜去设置

六个示范都在 21–23 字之间；完整写法、预览文本公式与三个预览示范见 subjects.md。

## 在真实发送平台替换图片 URL

示例图片以内嵌 SVG data URI 存放，保证模板、截图与离线评审自包含。接入真实发送平台时有两个对接点：

1. src/issues/assets.json 的 assets 对象：把 feature_thumb_1、feature_thumb_2、feature_thumb_3、podcast_cover 四个值替换为已托管、可匿名访问的 https 图片地址；
2. 每期数据里的引用键不变：平台新功能条目仍写 thumb，播客条目仍写 cover，build 会自动把键映射到 asset 与 cover_asset。

替换时保持原尺寸比例：平台新功能小图为 104×70，播客封面按模块声明尺寸等比缩放。图片托管后建议用同一封测试邮件分别验证「图片被拦截」与「图片正常显示」两种客户端表现，因为部分客户端默认不加载远程图片，alt 文案必须独立可读。

## 可复现的边界

- build 对每期做硬校验：模块必须存在于 manifest、整块重复不超过 2、条目不超过上限、导读不超过 80 字、主题行不超过 25 字、整封小于 102400 字节；
- check 对产物做逐条判定：模块数量与顺序、删除/重复变体的表格闭合、资源模块联系方式零命中、全邮件联系方式零命中、纯文本覆盖全部栏目、本机路径与 file URL 零命中；
- check-negative 用违规样本反向证明扫描规则有效，避免「规则写错但产物刚好干净」的假阴性；
- 所有证据文件只写相对路径，截图页脚不含路径信息。
- 仓库用 `.gitattributes`（`* -text`）固定按 LF 检出：Windows 默认的 autocrlf 会把模板换行变成 CRLF，导致整封字节数虚增、主题行解析失效——评审 clone 后直接跑命令即可复现本文的数字。