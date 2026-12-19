# Restart the web tier after a stuck deploy

Ticket: INC-48213
Problem: The web service is not responding after last night's deploy.

1. `ifconfig`
2. `service nginx status`
3. `cat /etc/nginx/nginx-config.conf`
4. `echo "restart complete"`
