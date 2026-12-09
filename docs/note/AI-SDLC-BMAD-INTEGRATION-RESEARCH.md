# AI-SDLC và khảo sát tích hợp BMAD

**Cập nhật:** 2026-12-09
**Phạm vi:** Ghi nhận tài liệu chính thức và đánh giá BMAD cho repository PNTECH. Hai plugin BMAD đã được cài ở cấu hình Codex của người dùng; chưa chạy setup trong repo, chưa làm pilot, chưa cấu hình CI/CD và chưa thay đổi cách deploy.

## Tóm tắt

- **BMAD Method** là phương pháp và bộ skill/agent hỗ trợ làm rõ yêu cầu, lập kế hoạch theo mức độ cần thiết, xây dựng, review và kiểm tra thay đổi. Với thay đổi nhỏ, có thể đi thẳng vào build; ticket tree phù hợp với công việc lớn hơn.
- **AI-SDLC** là lớp đặc tả và điều phối quy trình phát triển có AI: readiness gate, pipeline, quality gate, chính sách quyền tự chủ, runner và hồ sơ review. Website hiện ghi phiên bản `v1alpha1`.
- Hai công cụ có thể bổ trợ, nhưng không cần triển khai đồng thời ngay. Đề xuất đánh giá BMAD trước cho quy trình làm việc trong repo; chỉ cân nhắc AI-SDLC khi có nhu cầu điều phối issue/PR tự động và quality gate có bằng chứng.
- Deploy production tiếp tục là bước riêng cần yêu cầu rõ ràng và kiểm tra thủ công theo quy trình của PNTECH.

## BMAD Method

Tài liệu BMAD mô tả bốn hoạt động: **Clarify**, **Plan**, **Build and verify**, **Learn and adjust**. Đây không phải checklist bắt buộc chạy đủ cho mọi thay đổi. Bug nhỏ có thể bắt đầu trực tiếp từ Build; tính năng lớn hơn được chia thành initiative/epic/story với yêu cầu và tiêu chí nghiệm thu. Một build hoàn tất ở trạng thái `built`; người dùng xem kết quả và xác nhận done. [How BMad Works](https://docs.bmad-method.org/start/how-bmad-works/), [Build and Verify](https://docs.bmad-method.org/build/build-and-verify/)

Tài liệu cài đặt hiện hướng dẫn cài module `core-tools` và `method`, chạy `/bmad setup`, sau đó dùng `bmad-build` hoặc hỏi skill `bmad`. Có hỗ trợ Codex qua installer/marketplace; quy trình cài đặt tạo runtime config và helper scripts trong `_bmad/`, còn ticket và planning artifacts được đặt trong `_bmad-output/`. Hướng dẫn nêu Node.js 22+, npm, Git và `uv` là điều kiện cần. [Install BMad](https://docs.bmad-method.org/start/install-bmad/)

Với repo đã có sẵn, BMAD khuyên đọc code hiện có, tránh viết tài liệu mô tả lại những gì source đã thể hiện; chỉ tạo plan/epic khi độ lớn hoặc rủi ro cần đến. Skill `bmad-project-context` có thể đề xuất thiết lập/cập nhật `AGENTS.md`; cần xem diff và giữ nguyên các quy tắc thủ công đã được duyệt. Root `AGENTS.md` đã được tạo và `.gitignore` được cập nhật để theo dõi nó cùng hướng dẫn FE. [Start in an Existing Codebase](https://docs.bmad-method.org/existing-codebases/start-in-an-existing-codebase/), [Project Context](https://docs.bmad-method.org/existing-codebases/set-and-maintain-project-context/)

## AI-SDLC

AI-SDLC tự mô tả là framework governance/lifecycle mã nguồn mở theo Apache 2.0, không phải coding agent. Mô hình khai báo tài nguyên như Pipeline, Decision, AgentRole, QualityGate và AutonomyPolicy; CLI/orchestrator có thể nhận task, áp Definition-of-Ready, điều phối runner trong worktree cô lập, review và mở PR hoặc merge tùy policy. Các gate có mức advisory, soft-mandatory hoặc hard-mandatory. [AI-SDLC](https://ai-sdlc.io/), [Getting Started](https://ai-sdlc.io/docs/getting-started), [Autonomous Orchestrator](https://ai-sdlc.io/docs/concepts/autonomous-orchestrator)

Framework nhấn mạnh review trên harness độc lập, bằng chứng thực thi, quyền tự chủ tăng dần theo số liệu, và ghi nhận chi phí/model theo vai trò. Đây là các năng lực được tài liệu dự án công bố; chưa được kiểm chứng riêng trên PNTECH. Website và tài liệu hiện gọi API/version là `v1alpha1`, vì vậy nên coi việc dùng thật là một thử nghiệm có kiểm soát thay vì mặc định đặt thành cổng bắt buộc cho release. [FAQ](https://ai-sdlc.io/faq), [Agent Autonomy Levels](https://ai-sdlc.io/guides/agent-autonomy-levels)

Tài liệu tích hợp có nhiều chế độ: trang chủ mô tả Codex dùng MCP advisor để nhận context/constraints trong khi execution/review ở Claude Code; tài liệu CLI cũng liệt kê Codex runner. Cần xác định rõ chế độ và runner sẽ dùng trước khi đánh giá tích hợp. [AI-SDLC](https://ai-sdlc.io/), [Getting Started](https://ai-sdlc.io/docs/getting-started)

## So sánh theo nhu cầu hiện tại

| Nhu cầu | BMAD | AI-SDLC |
|---|---|---|
| Phân tích một bug hoặc thay đổi cụ thể | Build trực tiếp, đọc source và hỏi khi còn thiếu quyết định | Có thể đưa task qua readiness gate/pipeline |
| Tính năng nhiều phần | Initiative/epic/story, tiêu chí nghiệm thu và build plan | Pipeline/dependency routing, task readiness và policy |
| Code và sửa lỗi phát hiện trong review | `bmad-build` có bước tự review/triage; review riêng có thể chạy thêm | Tách implement/review runner, quality gate, evidence |
| Kiểm tra sản phẩm | Skill QA có thể tạo API/E2E test; walkthrough/manual inspection vẫn cần | Gate có thể chặn merge theo các check đã khai báo |
| Tự động hóa issue → PR | Không phải trọng tâm mặc định; `bmad-build-auto` làm từng story sẵn sàng | Orchestrator là phần trọng tâm, có thể điều phối backlog đến PR |
| Deploy production | Không mặc định tự deploy; con người đánh dấu hoàn tất | Có adapter/policy cho pipeline, cần cấu hình cẩn thận; không tự cấp quyền deploy |

## Hướng đánh giá BMAD cho PNTECH

Repo là ứng dụng hiện có với `fe/` Next.js và `be/` NestJS/Prisma. Bước đầu nên thử workflow BMAD trên một thay đổi nhỏ, rủi ro thấp, không thay đổi dữ liệu production:

1. Prerequisites trên máy đã được kiểm tra; cài đặt marketplace Codex và plugin `bmad-core-tools` + `bmad-method` v7.2.1 đã hoàn tất.
2. Xem trước các file/folder BMAD sẽ tạo, đặc biệt `_bmad/`, `_bmad-output/` và mọi thay đổi tới hướng dẫn agent.
3. Giữ nguyên policy riêng của dự án: không tự reset/import DB, không lộ secrets, không deploy production nếu chưa được yêu cầu; test/build theo phạm vi và báo kết quả đúng thực tế.
4. Chạy thử một bug nhỏ đã có tiêu chí xác nhận; quan sát chất lượng phân tích, diff, test, review, lượng tài liệu sinh ra và trải nghiệm Codex.
5. Chỉ sau khi thử mới quyết định phần nào cần commit vào repo, phần nào là cấu hình cục bộ, và có cần bật module QA hoặc automation không.

Chưa chạy `bmad setup` trong repo: lệnh này tạo runtime config/helper scripts trong `_bmad/`. Chưa chạy `bmad-project-context`, vì skill đó có thể đề xuất sửa `AGENTS.md`; thay đổi cần được xem riêng trong worktree pilot.

## Nguồn chính thức

- [BMad Method documentation](https://docs.bmad-method.org/)
- [BMad install](https://docs.bmad-method.org/start/install-bmad/)
- [BMad existing codebase guidance](https://docs.bmad-method.org/existing-codebases/start-in-an-existing-codebase/)
- [AI-SDLC documentation](https://ai-sdlc.io/)
- [AI-SDLC getting started](https://ai-sdlc.io/docs/getting-started)
- [AI-SDLC adoption guide](https://ai-sdlc.io/guides/adopting-ai-sdlc)

## Cập nhật trạng thái repo — 2026-12-09

Trong bước chuẩn bị BMAD, root `AGENTS.md` đã được tạo; `.gitignore` cho phép Git theo dõi hướng dẫn root và FE. Quy tắc fetching FE đã được thu hẹp theo mô hình Next.js + NestJS. Hai plugin BMAD đã được cài vào cấu hình Codex toàn cục; chưa chạy setup hoặc pilot trong repo.
