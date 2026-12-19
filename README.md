# 复盘手记

面向 Hyperliquid 和证券交易的中文复盘工具。行情用 K 线展示，交易、观点和自选分区保存在当前浏览器。

## 本地运行

安装 Node.js 20 或更高版本。在项目目录运行下面的命令。

```sh
node local.cjs
```

打开 [本地网站](http://127.0.0.1:5137/) 或 [K 线复盘](http://127.0.0.1:5137/#kline)。Windows 用户也可以双击 `启动复盘.cmd`。静态资源和前端依赖已随仓库提供，无需安装 npm 包。

## 标的分区

在 K 线顶部点击「标的分区」。加密货币默认显示 BTC、ETH 和 HYPE 三个主站永续合约。其他分区根据主网目录及可用分类生成。切换分区后，点击标的即可打开图表。

- 点击「添加标的」可从完整目录中选回隐藏的合约或现货，也可以填写自定义代码。
- 点击铅笔可设置显示名称和所属分区。行情查询与成交匹配始终使用交易所代码。
- 可以新建、改名、排序和删除分区。删除分区时，原有标的转到未分区。
- 支持拖动换区和批量管理。移除标的只改变列表，历史成交和复盘观点仍可回看。

## 交易与复盘

- 点击「同步钱包」输入主网公开地址或子账户地址。只读查询无需私钥、助记词或钱包签名。页面可见时可以每 5 分钟自动同步。首次成交历史受接口最近 10,000 条的限制。
- 选择「导入成交」导入 Hyperliquid 永续合约 Trade History。普通账户支持券商 Excel 和 CSV 交割单。钱包和手动账户分别保存，避免重复统计。
- 在 K 线上选取入场、出场位置或记录观点。配对平仓按先进先出法计算，按数量分摊费用。钱包资金费独立显示，现货保留成交明细。
- 浏览器会直接向 [Hyperliquid Info 接口](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) 请求行情、市场目录及用户选择同步的公开地址数据。可离线查看最近缓存或导入本地 K 线。

## 数据与备份

数据保存在浏览器 localStorage 和 IndexedDB 中。浏览器、设备或站点地址不同，存储区也不同。清除浏览器数据之前，请先从设置中备份账户，另行保存需要的成交、资金费以及自选分区配置。账户备份不包含自选分区。点击设置里的「导出分区」和「导入分区」可以在浏览器之间转移分区、别名和排序。请勿将个人交割单或备份提交到公开仓库。

## 测试

```sh
node --test broker.test.cjs wallet.test.cjs watchlist.test.cjs
```

自动化测试采用构造数据，无需提供钱包地址。

## 第三方组件

图表使用 [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/)，表格解析使用 [SheetJS](https://sheetjs.com/)，图标来自 [Lucide](https://lucide.dev/)。对应许可文本位于 `dist/vendor/` 和 `dist/lucide-LICENSE.txt`。
