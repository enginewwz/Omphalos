# 隔离开发环境

本项目使用独立的 `DSH_HOME`（`<repo>/.dsh`）开发和测试 Omphalos 插件，不修改默认的 `~/.dsh`、默认 profile 或当前运行的 dsh 会话。

## 启动

```sh
scripts/dsh-omphalos.sh
```

启动后会打印类似 `http://127.0.0.1:3081/...` 的地址，在浏览器中打开即可。脚本前台运行，`Ctrl-C` 停止，不使用 daemon、tmux 或修改 shell 配置。

默认行为：

- `DSH_HOME=<repo>/.dsh`
- 端口 `3081`，与默认实例的 `3080` 分开
- 不自动打开浏览器
- 通过 `--patch` 加载 `.dsh/omphalos/dev.patch.yml` 指向的插件开发入口
- 不会继承调用者的 `DSH_SESSION_ID` 等会话身份

可覆盖的环境变量：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `DSH_OMPHALOS_HOME` | `<repo>/.dsh` | 隔离 home |
| `DSH_OMPHALOS_PORT` | `3081` | Web 端口 |
| `DSH_OMPHALOS_PATCH` | `<home>/omphalos/dev.patch.yml` | 开发用 patch 覆盖层；当前指向 `plugin/index.js` |

例如：

```sh
DSH_OMPHALOS_PORT=3090 scripts/dsh-omphalos.sh
```

## 已初始化的内容

```text
.dsh/
  profiles/web/              # 从 web 模板初始化的隔离 profile
  .credentials.yaml          # 仅复制了主实例的 DEEPSEEK_API_KEY
  sessions/                  # 从主实例 seed 来的当前项目会话
  storages/workspace.json    # 对应的 workspace 记录
```

- 隔离 home 不包含主实例的账户登录记录；模型调用依赖 `.credentials.yaml` 中的 `DEEPSEEK_API_KEY`，也可以用启动时的环境变量 `DEEPSEEK_API_KEY` 覆盖。
- 已 seed 一条当前项目的会话。若文件尚未被主实例落盘，看到的是复制那一刻的快照。
- 主实例继续运行不受影响；隔离实例的 session、workspace 和插件数据都在 `.dsh` 内。
- `.dsh` 含凭据和 session 日志，已被 `.gitignore` 忽略，不要提交或拷给别人。

启动后在会话头部点击“地图”，或从右侧栏引导页打开 **Omphalos**。首次打开会为当前 session 启用地图，并调用当前会话模型把项目划分为模块；划分结果按仓库缓存在 `.dsh/omphalos/repos/`。模型在后续 turn 中可通过 `omphalos` 工具更新地图。模型不可用时地图回退到目录视图，可在界面重试。

## 更新 seed 会话

先在隔离实例中按 `Ctrl-C`，再执行：

```sh
scripts/seed-session.sh
```

默认复制当前项目 workspace 中最新的一条 session。也可以显式指定：

```sh
scripts/seed-session.sh session-<id>
```

脚本只读取 `~/.dsh`，不会修改主实例。

## 插件接入

当前已通过 `.dsh/omphalos/dev.patch.yml` 加载 `plugin/` 下的 Omphalos，不需要安装进 profile。覆盖层内容：

```yaml
- insert:
    - id: omphalos
      name: '/absolute/path/to/prj-omphalos/plugin/index.js'
```

重启 `scripts/dsh-omphalos.sh` 即可加载。Host 端修改后需要重启；Client 端改动后按 Web UI 的刷新规则处理。

`plugin/` 同时已经带可安装的 DSH bundle 声明，协作者可以通过 **Plugins > Add plugin** 选择本地目录 `plugin/` 安装进自己的 profile；本仓库的开发脚本仍使用上面的覆盖层方式，不把插件写入 `.dsh` 的 profile。这个安装路径尚未经过 Plugin Manager 的真实 UI 验证，当前环境也没有浏览器控制工具。

## 重置

```sh
rm -rf .dsh
DSH_HOME="$PWD/.dsh" dsh --profile web --dump-config >/dev/null
scripts/seed-session.sh
```

重置前先停止隔离实例。`rm -rf .dsh` 只会删除隔离环境；其中仅含 API key 的凭据文件也会一起删除。重置后可以 `DEEPSEEK_API_KEY=... scripts/dsh-omphalos.sh` 启动，或在初始化后的 Web UI 中重新配置模型凭据。

## 核对

```sh
# 隔离实例是否在运行（默认端口）
# 不带登录 token 时返回 401 属正常；能连上并返回 HTTP 状态码即说明服务在监听
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3081/

# 隔离 home 和 seed 的会话
find .dsh -maxdepth 4 -type f | sort
```
