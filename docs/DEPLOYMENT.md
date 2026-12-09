# Triển khai Finsight lên website (Oracle Always Free, 0đ)

Kết quả cuối cùng: website `https://<tên>.duckdns.org` có HTTPS, chạy 24/7 trên
máy ảo miễn phí của Oracle. Máy tính của bạn **không cần bật**; laptop chỉ dùng để
SSH vào khi cần cập nhật hoặc sửa lỗi.

```
Người dùng ──► https://<tên>.duckdns.org
                 │
                 ▼
  Máy ảo Oracle Always Free (ARM 4 OCPU / 24 GB RAM, Ubuntu 24.04)
    └─ docker compose (docker-compose.prod.yml)
         ├─ web       Caddy: HTTPS tự động + giao diện React (cổng 80/443)
         ├─ backend   FastAPI + model embedding
         ├─ postgres  ─┐
         ├─ qdrant    ─┼─ chỉ chạy trong mạng nội bộ Docker, không mở ra Internet
         └─ redis     ─┘
                 │
                 ▼
             Groq API (gói free)
```

**Các file liên quan trong repo:**

| File | Vai trò |
| --- | --- |
| `Dockerfile` | Build frontend, backend và image Caddy |
| `docker-compose.prod.yml` | Toàn bộ hệ thống production |
| `Caddyfile` | HTTPS, trả giao diện React, chuyển `/api` sang backend |
| `.env.prod.example` | Mẫu cấu hình. Trên server copy thành `.env.prod` (**không commit**) |
| `requirements-serve.txt` | Thư viện Python cho API (không có bộ OCR nặng) |
| `scripts/server-setup.sh` | Cài đặt server lần đầu |
| `scripts/deploy.sh` | Cập nhật code và khởi động lại |
| `scripts/backup.sh` / `scripts/restore.sh` | Backup và khôi phục |
| `scripts/duckdns-update.sh` | Giữ tên miền DuckDNS trỏ đúng IP |

---

## Bước 0. Chuẩn bị (khoảng 15 phút)

- [ ] **Groq API key**: https://console.groq.com/keys
- [ ] **SSH key trên laptop** (đây là chìa khoá để vào server):
  ```bash
  ssh-keygen -t ed25519 -f ~/.ssh/finsight -C finsight-server
  cat ~/.ssh/finsight.pub      # dùng ở bước 1.4
  ```
  **Lưu thêm một bản** file `~/.ssh/finsight` vào trình quản lý mật khẩu
  (Bitwarden, 1Password) hoặc USB. Mất file này thì vẫn cứu được (xem mục 8),
  nhưng sẽ mất công.
- [ ] Code đã được push lên GitHub.

## Bước 1. Tài khoản và máy ảo Oracle (khoảng 1 giờ)

### 1.1 Đăng ký

1. Vào https://www.oracle.com/cloud/free/ và chọn **Start for free**.
2. **Home Region: chọn `Singapore`**. Region này **không đổi được** về sau.
3. Dùng thẻ Visa/Master **chính chủ**, thông tin khai báo khớp với thẻ. Oracle chỉ
   giữ tạm một khoản nhỏ để xác minh rồi hoàn lại.
4. Bật **xác thực hai bước** (MFA) cho tài khoản. Lưu email và mật khẩu vào trình
   quản lý mật khẩu. **Tài khoản Oracle là thứ quan trọng nhất cần giữ.**

### 1.2 Nâng lên Pay-As-You-Go và đặt cảnh báo chi phí

Với tài khoản free, Oracle có thể **thu hồi máy nhàn rỗi** (CPU, mạng, RAM đều dưới
khoảng 20% trong 7 ngày); web demo ít người dùng rất dễ bị. Tài khoản
Pay-As-You-Go **vẫn 0đ** cho tài nguyên Always Free và không bị thu hồi vì lý do này.

1. **Billing & Cost Management → Upgrade and Manage Payment → Upgrade to Pay As You Go.**
2. **Billing & Cost Management → Budgets → Create Budget**:
   - Amount: `1` USD.
   - Alert rule: *Actual spend*, threshold `1` %, gửi về email của bạn.

   Chỉ cần phát sinh 1 xu là bạn nhận được email.
3. **Từ giờ chỉ tạo tài nguyên có nhãn "Always Free-eligible".**

### 1.3 Tạo máy ảo

**Compute → Instances → Create instance:**

| Mục | Chọn |
| --- | --- |
| Name | `finsight` |
| Image | **Canonical Ubuntu 24.04** |
| Shape | **Change shape → Ampere → `VM.Standard.A1.Flex`**, **4 OCPU, 24 GB** |
| Networking | *Create new virtual cloud network* + *public subnet*, **Assign a public IPv4 address** |
| SSH keys | **Paste public key**: dán nội dung `~/.ssh/finsight.pub` |
| Boot volume | *Specify a custom size*: **100 GB** (Always Free cho tổng 200 GB) |

Nếu báo **"Out of capacity"**: thử lại sau vài giờ, hoặc đổi *Availability domain*.
Có thể cần thử nhiều lần trong 1–2 ngày.

### 1.4 Gắn IP cố định (Reserved Public IP, miễn phí)

**Instance → Attached VNICs → (VNIC) → IPv4 Addresses → ⋮ → Edit:**

1. Chọn **No public IP** và lưu (để gỡ IP tạm).
2. Edit lại, chọn **Reserved public IP → Create a new reserved IP**, đặt tên
   `finsight-ip` và lưu.
3. Ghi lại IP này (ví dụ `140.245.x.x`).

### 1.5 Mở cổng 80/443 trên Oracle (chỗ mở cổng thứ nhất)

**Networking → Virtual cloud networks → (VCN vừa tạo) → Security Lists → Default
Security List → Add Ingress Rules**:

| Source CIDR | IP Protocol | Destination Port |
| --- | --- | --- |
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |
| `0.0.0.0/0` | UDP | `443` |

Cổng 22 (SSH) đã có sẵn. **Không** mở 5432, 6333 hay 6379.

### 1.6 Tên miền DuckDNS

1. Đăng nhập https://www.duckdns.org (bằng GitHub hoặc Google).
2. Tạo subdomain, ví dụ `finsight-demo` (thành `finsight-demo.duckdns.org`).
3. Điền IP ở bước 1.4 vào ô *current ip* và bấm **update ip**.
4. Copy **token** ở đầu trang (dùng ở bước 3.2).

## Bước 2. Cài đặt server (khoảng 20 phút)

### 2.1 SSH vào máy

Trên laptop, thêm vào `~/.ssh/config`:

```
Host finsight
    HostName <IP ở bước 1.4>
    User ubuntu
    IdentityFile ~/.ssh/finsight
```

Sau đó chỉ cần gõ `ssh finsight`.

### 2.2 Lấy code về

Nếu repo **public**:

```bash
sudo mkdir -p /opt/finsight && sudo chown ubuntu:ubuntu /opt/finsight
git clone https://github.com/<user>/<repo>.git /opt/finsight
```

Nếu repo **private**: tạo *deploy key* chỉ có quyền đọc.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" && cat ~/.ssh/github_deploy.pub
# GitHub → repo → Settings → Deploy keys → Add key (không tick "Allow write access")
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n' >> ~/.ssh/config
sudo mkdir -p /opt/finsight && sudo chown ubuntu:ubuntu /opt/finsight
git clone git@github.com:<user>/<repo>.git /opt/finsight
```

### 2.3 Chạy script cài đặt

```bash
cd /opt/finsight
bash scripts/server-setup.sh
exit                         # thoát rồi ssh lại để quyền docker có hiệu lực
```

Script này làm các việc sau:
- Cập nhật hệ thống.
- **Mở cổng 80/443 trong iptables** (chỗ mở cổng thứ hai; image Ubuntu của Oracle chặn mặc định).
- Chỉ cho đăng nhập SSH bằng key, cấm đăng nhập root.
- Cài `fail2ban` và tự động cập nhật bảo mật.
- Cài Docker và tạo swap 4 GB.

> Không dùng `ufw` trên máy Oracle: nó xung đột với các luật iptables có sẵn của Oracle.

## Bước 3. Deploy lần đầu (khoảng 30–60 phút, phần lớn là chờ build)

### 3.1 Cấu hình

```bash
ssh finsight
cd /opt/finsight
cp .env.prod.example .env.prod
openssl rand -hex 24          # copy kết quả làm POSTGRES_PASSWORD
nano .env.prod
```

Các dòng bắt buộc phải sửa:

```
FINSIGHT_DOMAIN=finsight-demo.duckdns.org
DUCKDNS_SUBDOMAIN=finsight-demo
DUCKDNS_TOKEN=<token DuckDNS>
POSTGRES_PASSWORD=<chuỗi hex vừa tạo>
GROQ_API_KEY=<key Groq>
```

Tuỳ chọn: muốn bật nút **Đăng nhập với Google**, tạo OAuth client ID (loại *Web application*) trong Google Cloud Console → APIs & Services → Credentials, thêm `https://<FINSIGHT_DOMAIN>` vào *Authorized JavaScript origins*, rồi điền `GOOGLE_CLIENT_ID=<client id>`. Để trống thì vẫn đăng nhập bằng email bình thường.

Rồi khoá file lại: `chmod 600 .env.prod`.

### 3.2 Chạy

```bash
bash scripts/duckdns-update.sh     # phải in ra "duckdns: OK"
bash scripts/deploy.sh
```

Lần đầu sẽ lâu: build image trên ARM, tải model embedding khoảng 2 GB, và Caddy xin
chứng chỉ HTTPS. Script tự chờ đến khi `https://<domain>/api/health` phản hồi.

### 3.3 Cài các tác vụ tự động

Gõ `crontab -e` và thêm:

```
*/5 * * * * cd /opt/finsight && bash scripts/duckdns-update.sh >/dev/null 2>&1
0 3 * * *   cd /opt/finsight && bash scripts/backup.sh >> $HOME/backup.log 2>&1
```

### 3.4 Checklist sau khi deploy

- [ ] `https://<domain>` mở được, có ổ khoá HTTPS hợp lệ.
- [ ] `http://<domain>` tự chuyển sang `https://`.
- [ ] `https://<domain>/api/health` có `"llm_configured": true`.
- [ ] Đăng ký, đăng xuất rồi đăng nhập lại được.
- [ ] Tạo session, upload một PDF, trạng thái chuyển sang xong, hỏi đáp có trích dẫn.
- [ ] Reload trang khi đang ở `/login` hoặc trong một session: không bị 404.
- [ ] **Từ laptop** chạy `nc -zv -w3 <IP> 5432; nc -zv -w3 <IP> 6333; nc -zv -w3 <IP> 6379`:
      cả ba phải **thất bại** (timeout hoặc refused).
- [ ] `docker compose -f docker-compose.prod.yml --env-file .env.prod restart backend`:
      model **không** bị tải lại (khởi động lại nhanh hơn lần đầu).

## Bước 4. Backup ra ngoài server (khoảng 30 phút)

Backup nằm trên cùng máy Oracle thì **không phải là backup**: nếu mất máy là mất
luôn. Phần dưới đây đẩy backup lên Google Drive miễn phí bằng `rclone`.

1. Cài rclone trên server: `curl https://rclone.org/install.sh | sudo bash`
2. Cài rclone trên laptop: `brew install rclone` (macOS).
3. Trên server chạy `rclone config`:
   - `n` (new remote), name: `gdrive`, storage: `drive`.
   - Bỏ trống client_id/secret, scope: `1` (full access).
   - **"Use web browser to automatically authenticate?" → `n`**.
   - rclone in ra một lệnh `rclone authorize "drive" "..."`. **Chạy lệnh đó trên
     laptop**, đăng nhập Google trên trình duyệt, rồi copy token dán lại vào server.
4. Trong `.env.prod` đặt `RCLONE_REMOTE=gdrive:finsight-backups`.
5. Chạy thử `bash scripts/backup.sh`. Phải thấy dòng `copied to gdrive:...`.

Backup gồm 3 phần:
- Postgres (`pg_dump`).
- File upload (volume `sessions`).
- Vector Qdrant (Qdrant tạm dừng vài giây lúc sao chép).

Giữ 7 ngày trên server và 14 ngày trên Drive.

**Thử restore ít nhất một lần** (nên làm ngay sau lần deploy đầu, khi chưa có
dữ liệu thật):

```bash
bash scripts/restore.sh ~/backups/<thư mục mới nhất>
```

## Bước 5. Theo dõi uptime (khoảng 5 phút)

1. Đăng ký https://uptimerobot.com (free).
2. **Add New Monitor → HTTP(s)**, URL `https://<domain>/api/health`, tần suất 5 phút.
3. Alert gửi về email của bạn. Web chết là bạn biết trong vòng 5 phút.

## Bước 6. Cập nhật code về sau

Trên laptop push code lên `main`, rồi chạy:

```bash
ssh finsight 'cd /opt/finsight && bash scripts/deploy.sh'
```

Website gián đoạn khoảng 20–60 giây trong lúc backend load lại model.

**(Tuỳ chọn) Tự động deploy bằng GitHub Actions:** thêm job sau vào
`.github/workflows/ci.yml`. Trước đó, tạo một SSH key riêng cho GitHub, thêm public
key vào `~/.ssh/authorized_keys` trên server, rồi đặt các secret `DEPLOY_HOST`
(là IP) và `DEPLOY_SSH_KEY` (là private key).

```yaml
  deploy:
    needs: [backend-tests]
    if: github.ref == 'refs/heads/main' && github.event_name == 'push'
    runs-on: ubuntu-latest
    steps:
      - uses: appleboy/ssh-action@v1.0.3
        with:
          host: ${{ secrets.DEPLOY_HOST }}
          username: ubuntu
          key: ${{ secrets.DEPLOY_SSH_KEY }}
          command_timeout: 30m
          script: cd /opt/finsight && bash scripts/deploy.sh
```

---

## 7. Sổ tay vận hành

Tất cả lệnh chạy trên server, trong thư mục `/opt/finsight`. Để gõ ngắn hơn:

```bash
alias dc='docker compose -f docker-compose.prod.yml --env-file .env.prod'
echo "alias dc='docker compose -f docker-compose.prod.yml --env-file .env.prod'" >> ~/.bashrc
```

| Muốn làm gì | Lệnh |
| --- | --- |
| Xem các container | `dc ps` |
| Xem log backend (theo dõi liên tục) | `dc logs -f --tail 100 backend` |
| Xem log Caddy (lỗi HTTPS) | `dc logs --tail 100 web` |
| Khởi động lại backend | `dc restart backend` |
| Tắt toàn bộ / bật lại | `dc down` / `dc up -d` |
| RAM và CPU từng container | `docker stats --no-stream` |
| Dung lượng ổ đĩa | `df -h /` và `docker system df` |
| Dọn image cũ | `docker image prune -f` |
| Vào Postgres | `dc exec postgres psql -U finsight finsight` |

> **Không bao giờ chạy `dc down -v`.** Cờ `-v` xoá luôn database, vector và file upload.

### Xử lý sự cố

| Triệu chứng | Kiểm tra | Cách sửa |
| --- | --- | --- |
| Không vào được web, timeout | `dc ps`. Từ laptop: `curl -I http://<domain>` | Container chết thì `dc up -d`. Nếu tất cả container đều chạy: kiểm tra Security List (1.5) và iptables (`sudo iptables -L INPUT -n \| grep -E '80\|443'`) |
| Trình duyệt báo lỗi chứng chỉ | `dc logs web \| grep -i -E 'error\|acme'` | DNS chưa trỏ đúng IP (`dig +short <domain>`) hoặc cổng 80 bị chặn. Sửa xong chạy `dc restart web` |
| Web mở được nhưng chat báo lỗi 502 | `dc logs --tail 50 backend` | Thường do hết quota Groq (429) hoặc key sai. Đợi quota làm mới hoặc kiểm tra `GROQ_API_KEY` |
| Người dùng báo lỗi 429 | — | Họ đã chạm giới hạn câu hỏi/upload. Chỉnh `FINSIGHT_CHAT_LIMIT_PER_HOUR` trong `.env.prod`, rồi `dc up -d backend` |
| Upload kẹt ở "đang xử lý" | `dc logs backend \| grep -i -E 'error\|killed'` và `docker stats` | Nếu backend bị kill vì hết RAM: giảm `FINSIGHT_MAX_UPLOAD_MB` hoặc tăng `BACKEND_MEM_LIMIT` |
| Ổ đĩa đầy | `df -h /`, `du -sh ~/backups` | `docker image prune -af`, giảm `KEEP_DAYS` |
| Máy bị Oracle dừng | Trang Oracle → Instances | Bấm **Start**. Nếu máy đã mất: tạo máy mới (bước 1.3–1.5, gắn lại reserved IP cũ), làm lại bước 2–3, rồi `rclone copy gdrive:finsight-backups/<bản mới nhất> ~/restore` và `bash scripts/restore.sh ~/restore` |
| Mất SSH key | — | Trang Oracle → Instance → **Console connection** (hoặc **Cloud Shell**), đăng nhập rồi thêm public key mới vào `~/.ssh/authorized_keys` |

### Bảo trì định kỳ (khoảng 15–30 phút/tháng)

- **Hằng tháng:** `df -h /`, `docker stats --no-stream`, `tail ~/backup.log`. Xem
  email từ UptimeRobot và Oracle Budget.
- **1–3 tháng/lần:** `bash scripts/deploy.sh` để build lại image, nhận bản vá mới.
  Nếu cần, `sudo apt upgrade && sudo reboot`. Docker tự bật lại các container.
- **Đổi model embedding:** sau khi đổi phải upload lại tài liệu (vector của model cũ
  không dùng được với model mới).

## 8. Những thứ phải giữ cẩn thận

| Thứ cần giữ | Lưu ở đâu | Nếu mất |
| --- | --- | --- |
| Email + mật khẩu Oracle (+ MFA) | Trình quản lý mật khẩu | **Mất quyền quản lý máy.** Đây là thứ quan trọng nhất |
| SSH key `~/.ssh/finsight` | Laptop + trình quản lý mật khẩu | Cứu được qua Console connection |
| File `.env.prod` | Chỉ trên server (có thể lưu thêm bản sao trong trình quản lý mật khẩu) | Tạo lại từ `.env.prod.example`. **Phải dùng đúng `POSTGRES_PASSWORD` cũ** để vào được database |
| Token DuckDNS, key Groq | Trình quản lý mật khẩu | Lấy lại trên trang của dịch vụ |

## 9. Rủi ro chính và cách đã xử lý

| Rủi ro | Đã xử lý bằng |
| --- | --- |
| Oracle thu hồi máy nhàn rỗi | Pay-As-You-Go (bước 1.2) |
| Phát sinh chi phí | Budget alert 1 USD, chỉ tạo tài nguyên Always Free |
| Mất dữ liệu | Backup hằng ngày lên Google Drive + thử restore (bước 4) |
| Hết quota Groq | Giới hạn 20 câu/giờ cho mỗi người dùng (`FINSIGHT_CHAT_LIMIT_PER_HOUR`) |
| Database lộ ra Internet | Compose production không mở cổng DB; checklist 3.4 kiểm tra |
| Bị dò SSH | Chỉ đăng nhập bằng key, `fail2ban` |
| Đổi IP | Reserved IP + script DuckDNS chạy mỗi 5 phút |
| Web chết không ai biết | UptimeRobot |
| PDF scan | OCR tắt trong production. Cần OCR offline (`python -m src.ocr`) rồi upload file Markdown |

Trước khi chia sẻ link rộng rãi, nên thêm vào giao diện:
- Một dòng *"Câu trả lời do AI tạo, không phải tư vấn đầu tư"*.
- Ghi chú rằng tài liệu được gửi tới Groq để xử lý.
