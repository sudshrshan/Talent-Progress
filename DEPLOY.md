# Deploy on AWS (EC2 + Nginx + HTTPS)

1. EC2: Ubuntu 24.04, small instance (t3.micro), security group ports 22 (your IP only), 80, 443. Attach an Elastic IP.
2. Domain: add an A record pointing to the Elastic IP.
3. Connect and install:
   ssh -i key.pem ubuntu@YOUR_IP
   sudo apt update && sudo apt install -y nginx unzip certbot python3-certbot-nginx
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
4. Upload and configure (from your computer):
   scp -i key.pem hr-site.zip ubuntu@YOUR_IP:~
   On the server: unzip hr-site.zip && cd hr-site && cp .env.example .env && nano .env   (set a strong ADMIN_PASSWORD)
5. Run as a service:
   sudo cp deploy/hrsite.service /etc/systemd/system/
   sudo systemctl enable --now hrsite
6. Nginx:
   sudo cp deploy/nginx.conf /etc/nginx/sites-available/hrsite
   sudo nano /etc/nginx/sites-available/hrsite        (replace YOUR_DOMAIN)
   sudo ln -s /etc/nginx/sites-available/hrsite /etc/nginx/sites-enabled/ && sudo rm -f /etc/nginx/sites-enabled/default
   sudo nginx -t && sudo systemctl reload nginx
7. HTTPS: sudo certbot --nginx -d YOUR_DOMAIN -d www.YOUR_DOMAIN
8. Backups: schedule EBS snapshots, or copy ~/hr-site/data somewhere safe regularly.
9. Updates: upload new files but never overwrite the data/ folder or .env, then: sudo systemctl restart hrsite

## Custom domain (.in / .com)
1. Buy the domain from any registrar (Route 53, GoDaddy, Namecheap, Hostinger, etc.).
2. At the registrar's DNS settings, add an A record for the root domain (and for `www`) pointing to your server's IP address.
3. Put the domain in `server_name` in `deploy/nginx.conf`, reload Nginx, then run certbot for HTTPS (step 7 above).
DNS changes can take from a few minutes to a few hours to start working.

## Keeping costs low
This app needs a small always-on server because it saves messages, resumes and PDFs to disk. Choose the smallest plan from any provider (a Lightsail entry plan, a budget VPS, or a small EC2 instance), and compare current prices before you buy. The domain name is a separate yearly cost.
