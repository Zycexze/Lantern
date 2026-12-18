# Lantern

**Lantern 是一款 Windows 桌面 SSH 工作階段管理器。** 你可以在同一個視窗連上多台 Linux 主機，切換終端、編輯遠端檔案，或在遠端執行 Codex 和 Claude Code。電腦重開或網路中斷後，Lantern 會嘗試接回仍在執行的 tmux 工作。

## 為什麼做 Lantern？

假設你在同一台主機開了四個 tmux 工作。兩個用來跑 Codex 和 Claude Code，一個跑測試，另一個看日誌。筆電重開後，四個工作都還在遠端，你卻得重新開終端、登入、查工作名稱，再逐一執行 `tmux attach`。如果 AI 工具已經退出，還得從歷史對話裡找出昨天那一筆。

Lantern 把這些步驟集中在一個工作區裡。

- **第一次連線**，選擇主機，勾選四個工作，按「開啟 4 個工作」。同一個 SSH 別名與連接埠共用一條連線，通常只需驗證一次。
- **工作時**，從側欄切換分頁，或把程式和日誌並排。分頁可以改名、釘選、記下進度，遠端的 tmux 名稱保持不變。
- **下次開啟**，Lantern 會還原分頁順序、分割配置和上次選取的工作，並嘗試重新連線。完成必要的 SSH 驗證後，就能繼續操作仍在執行的工作。

![Lantern 掃描遠端 tmux，勾選 data、logs、api、web 後可一次開啟四個工作](docs/images/tmux.png)

*本文截圖使用模擬主機與測試資料。*

**tmux 負責讓程序留在遠端，Lantern 負責記住並接回它們。** 只需要一般終端時，可以直接開 SSH，不必安裝 tmux。一般 Shell 斷線後無法還原原本的程序。

## 主要功能

| 你想做的事 | Lantern 怎麼做 |
| --- | --- |
| 管理多台主機 | 從本機 `~/.ssh/config` 選取主機別名，支援批次匯入、收藏、最近使用與搜尋。 |
| 一次接回多個工作 | 掃描既有 tmux 工作或建立新工作。網路暫時中斷時自動重試，也能手動「全部接回」。 |
| 同時看程式和日誌 | 跨主機左右或上下分割，拖曳調整比例，雙擊分割標題放大，或把分頁拖出成獨立視窗。 |
| 繼續 AI 開發 | 自動辨識目前的 Codex 或 Claude Code 對話。工具退出後，若已取得對話 ID，可在新 tmux 恢復。 |
| 修改遠端檔案 | 從目前終端的目錄開啟檔案總管，篩選、建立、編輯、上傳和下載檔案。 |
| 查看主機負載 | 在底部查看連線往返時間、CPU、記憶體、網路流量和可用的 NVIDIA GPU 使用率。 |

## 快速開始

### 1. 在 Windows 啟動 Lantern

目前版本為 **0.6.2，Windows 11 x64 原型，尚未簽章**。本機需要 .NET Framework 4.8、WebView2 Runtime 和 Windows OpenSSH Client。

從 GitHub 取得原始碼後，在 **PowerShell 7** 執行以下指令。首次建置需要網路，建置腳本會下載並核對相依套件。

```powershell
git clone https://github.com/Zycexze/Lantern.git
cd Lantern
.\build.ps1
.\bin\Lantern.exe
```

如果手上已有打包好的 `Lantern-Windows-x64.zip`，完整解壓縮後開啟 `Lantern\Lantern.exe` 即可。請保留同目錄的 `Transport.exe`、`mux.py`、DLL 和 `ui` 資料夾。

### 2. 選擇主機和連線方式

在「主機管理 → SSH Config」選取已設定的主機，或按「新增連線」輸入別名或 `user@host`。首次連線請核對主機指紋，並依終端提示驗證。

| 模式 | 適合情境 | 遠端需求 | 共用登入 | 斷線後 |
| --- | --- | --- | --- | --- |
| tmux 工作 | 長時間開發、跑測試、使用 AI 工具 | Linux、Python 3.6+、tmux | 是 | 可接回仍在執行的工作 |
| SSH 終端 | 臨時執行指令或編輯檔案 | Linux、Python 3.6+ | 是 | 重新開啟 Shell |
| 原生 SSH | 只有 SSH 的設備 | SSH 服務 | 否 | 重新登入 |

共用模式透過 SSH 在遠端執行隨附的 Python 程式，不需安裝常駐服務或另開連接埠。原生 SSH 使用獨立的 OpenSSH 連線，不提供遠端檔案、AI 整合或主機監控。

### 3. 接回既有 tmux 工作

點主機旁的 **tmux**，勾選想接回的工作。已有其他用戶端連入的工作預設不勾選，手動勾選會共用同一個遠端終端。沒有現成工作時，可輸入名稱建立新工作。

- **明天還要繼續**，保留分頁並關閉整個 Lantern。下次啟動會嘗試接回。
- **不想再自動接回**，關閉該 tmux 分頁。遠端工作會保留，稍後仍可重新選取。
- **暫時不想連線**，在側欄按暫停。已暫停的工作不會被「全部接回」重新開啟。

Lantern 只掃描預設 tmux socket。遠端主機重開、工作被刪除，或主機政策在登出時清除程序，都可能讓原工作消失。此時請重新掃描。直接在 tmux 內切換到其他 session，也不會更新 Lantern 原有的綁定。

## 使用 Codex 和 Claude Code

在遠端終端照常啟動工具。按分頁右鍵，選「AI 監控與恢復」，即可查看已辨識的工具、工作目錄和對話 ID。

| 目前狀況 | 如何繼續 |
| --- | --- |
| AI 工具仍在 tmux 內執行 | 直接接回原工作，無須再執行 resume。 |
| 工具已退出，Lantern 曾取得對話 ID | 核對目錄及 ID，按「在新 tmux 恢復此對話」。Lantern 會執行 `codex resume` 或 `claude --resume`。 |
| 無法確認對話 ID | 從原工具的歷史清單手動選擇。Lantern 不會拿同目錄最新的一筆代替。 |

預設辨識會比對 Linux 前景程序、Claude 程序紀錄和工具開啟的對話檔名。tmux 每個工作只追蹤目前作用中的窗格。辨識不要求安裝 Hook，結果受遠端權限和工具版本影響。恢復對話需要遠端仍保有歷史紀錄，且 SSH 的 `PATH` 能找到對應工具、tmux 和 Python 3。

<details>
<summary>選用進階功能：任務完成、失敗與等待確認通知</summary>

在「AI 監控與恢復 → 進階」啟用對應工具的 Hook，確認後 Lantern 會先備份設定，再合併事件設定。啟用後請重開該工具，Codex 使用者可用 `/hooks` 檢查及信任事件。Lantern 不會代替使用者批准命令。

- 預設設定檔為 `~/.codex/hooks.json` 和 `~/.claude/settings.json`，也會依登入時的 `CODEX_HOME` 或 `CLAUDE_CONFIG_DIR` 調整。旁邊的 `.lantern-backup` 只保留上一次修改前的版本。
- 事件程式與最近狀態存放在遠端 `~/.local/state/lantern`。記錄包含工具、對話 ID、目錄、狀態與時間，不保存提示詞或工具輸出。
- 側欄顯示最新事件，背景工作可觸發 Windows 通知。每次只同步最新狀態，短暫事件可能略過。
- 關閉「自動辨識 AI 對話」只會停止讀取。要移除 Hook，請在進階選項按「停用」。既有事件紀錄和程式會保留。

事件支援範圍依版本而異，請參考 [Codex Hooks](https://developers.openai.com/codex/hooks/) 和 [Claude Code Hooks](https://code.claude.com/docs/en/hooks)。

</details>

## 遠端檔案總管

按 **Ctrl + Shift + E** 或工具列的資料夾圖示，從目前 Shell 或 tmux 窗格的工作目錄開始瀏覽。找不到目錄時會回到家目錄。上方可輸入絕對路徑或以 `~/` 開頭的路徑。

![遠端檔案總管左側列出資料夾與檔案，右側打開 README.md 編輯內容](docs/images/files.png)

左側可篩選檔名、新增檔案、建立資料夾或上傳檔案。滑鼠移到檔案列右側可下載。按 **Ctrl + S** 儲存，按 **Esc** 返回終端。

- 一次編輯一份 UTF-8 文件。讀取、儲存、上傳與下載每檔上限為 **512 KiB**。每個目錄最多讀取前 3,000 筆，每次顯示 300 筆符合項目。
- 上傳和新增不覆寫同名檔。混合換行、符號連結及多重硬連結僅供讀取，二進位檔可下載。
- 儲存前會比對遠端版本。若檔案已被其他程序改寫或連線中斷，請先複製自己的修改，再重新開檔。
- 儲存會以同目錄暫存檔取代原檔，需要目錄寫入權限。保留一般權限及擁有者，不保證保留 ACL、延伸屬性或特殊權限。

## 常用操作

| 快捷鍵或操作 | 功能 |
| --- | --- |
| Ctrl + Shift + K 或 Ctrl + Shift + P | 搜尋主機或工作，按 Enter 開啟第一筆 |
| Ctrl + Tab | 切換最近兩個工作 |
| F2 或雙擊分頁 | 編輯顯示名稱、備註和釘選狀態 |
| Ctrl + C ／ Ctrl + V | 複製選取文字或貼上。未選取時 Ctrl + C 仍可中斷指令 |
| Ctrl + Shift + C ／ Ctrl + Shift + V | 終端複製或貼上 |
| 終端右鍵 | 有選取時複製，否則貼上 |
| Ctrl + F | 搜尋終端歷史或目前文件 |
| Ctrl + Shift + E | 開啟遠端檔案總管 |
| Ctrl + 滑鼠滾輪 | 調整終端字級 |
| Ctrl + 點選網址 | 在預設瀏覽器開啟連結 |
| F11 ／ Esc | 進入或離開專注模式 |

連線燈號為綠色已連線、橘色連線中或等待重試、紅色失敗或找不到工作、灰色暫停或已分離。主機資源預設每三秒取樣一次，可在「偏好設定」關閉。

## SSH 設定與資料存放

- **主機設定**　匯入時只保存選取的別名，不改寫本機 SSH Config。清單略過萬用字元、否定條件及重複的 Host，支援 `.ssh` 內的相對 Include。實際連線由本機 OpenSSH 解析。
- **登入驗證**　Lantern 不儲存或重送 SSH 密碼。重開程式、連線中斷、更換別名或連接埠後，可能需要再次驗證。跳板機、金鑰密語與多因素驗證也可能另外提示。
- **本機工作區**　`%LOCALAPPDATA%\Lantern\workspace.json` 和備份 `workspace.json.bak` 可能包含主機別名、工作名稱、備註、目錄和對話 ID。請勿在備註填入機密或公開這些檔案。
- **測試資料**　倉庫中的 [tests/fixtures/config](tests/fixtures/config) 是測試用的虛構 SSH 設定。使用 Lantern 不需要把自己的 SSH Config 或私鑰放進專案目錄。

## 開發與驗證

在專案根目錄執行以下命令。請先完成建置。

| 命令 | 用途 |
| --- | --- |
| `.\tests\run.ps1` | 使用獨立設定與模擬 SSH 測試啟動、分頁、分割、重連、注音、剪貼簿和遠端檔案介面 |
| `python tests/monitor_test.py` | 以暫存檔和模擬程序測試對話辨識、Hook、檔案讀寫及版本衝突 |
| `.\package.ps1` | 重新建置並產生 `Lantern-Windows-x64.zip` |

目前測試以本機模擬為主。實際 Linux 主機上的 tmux、AI 工具版本、微軟注音選字、網路切換和長時間高負載仍需實機驗證。

延伸閱讀：[可行性分析](Lantern-Feasibility.md) · [產品與技術規格書](Lantern-Spec.md)
