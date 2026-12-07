# PowerDNS Web

**English** | [Русский](README.ru.md)

PowerDNS Web is a web-based administration panel for PowerDNS servers. It lets you manage DNS zones and records in your browser, configure query forwarding in PowerDNS Recursor, and monitor your DNS services.

## Features

- Create and edit forward and reverse DNS zones.
- Manage Native, Master, and Slave zones. Records in Slave zones are read-only and receive updates from the primary server.
- Add, edit, and delete DNS records with input validation.
- Manage DNSSEC and view zone keys.
- Manage PowerDNS Recursor forward zones, including the root zone `.`.
- View PowerDNS statistics and logs.
- User accounts with administrator and read-only roles.
- English and Russian interfaces, with light and dark themes.

## UI demo

Run `node deploy/stand/serve.mjs` to try the interface with example data stored in your browser. [Setup](deploy/stand/README.md).

## Requirements

- Debian 12 or later, or Ubuntu 24.04 or later, on **amd64 (x86-64)**.
- PowerDNS Recursor with its API configured, if you want to manage DNS query forwarding.

Installation and updates use APT. You do not need to install .NET separately.

The installer sets up local MariaDB and PowerDNS Authoritative, creates separate databases for the panel and DNS zones, and connects the panel to the API. Configure replication, Recursor and the reverse proxy separately as needed.

## Installation

### 1. Add the repository

Run these commands on the server:

```sh
sudo apt update
sudo apt install curl gnupg ca-certificates
sudo install -d -m 0755 /etc/apt/keyrings

curl -fsSL http://repo.medvedev-it.com/keys/medvedev-it-apt.asc | sudo gpg --dearmor -o /etc/apt/keyrings/medvedev-it-apt.gpg
sudo chmod 0644 /etc/apt/keyrings/medvedev-it-apt.gpg

echo "deb [signed-by=/etc/apt/keyrings/medvedev-it-apt.gpg] http://repo.medvedev-it.com/ medvedev-it main" \
| sudo tee /etc/apt/sources.list.d/medvedev-it.list >/dev/null

sudo apt update
```

If this repository is already configured, you do not need to add it again.

### 2. Install and configure the panel

```sh
sudo apt install powerdns-web
```

Before unpacking PowerDNS Web, APT checks TCP/UDP 53 for DNS, TCP 8081 for the API, TCP 5000 for the panel, and TCP 3306 if MariaDB needs to start. An occupied port stops the PowerDNS Web installation with a diagnostic. An already running local MariaDB is reused.

Package configuration creates the databases and credentials, verifies the API at `http://127.0.0.1:8081`, and starts the panel at `http://127.0.0.1:5000`. Initial database provisioning requires local root access over the MariaDB Unix socket, as provided by a standard Debian or Ubuntu installation.

### 3. Open the panel and create an administrator account

You can use an SSH tunnel for your first sign-in. Run the following command on your computer, replacing `user@server` with your SSH username and server address:

```sh
ssh -L 5000:127.0.0.1:5000 user@server
```

Keep the SSH connection open and visit `http://127.0.0.1:5000` in your browser.

When signing in for the first time with a new database, enter your desired username and password. The panel will create an administrator account. Use those credentials for subsequent sign-ins.

For ongoing access through a domain name, configure Nginx with HTTPS. The package includes an example configuration:

```text
/usr/share/doc/powerdns-web/nginx.conf.example
```

Replace `dns.example.org` in the example with your domain. Restrict access to the panel to your infrastructure administrators.

## Getting started

- Add a DNS zone in the zones section, then open it to manage its records.
- For a Slave zone, specify the primary server addresses. On the primary server, click AXFR next to the zone and add the secondary server IP address.
- To manage Recursor, enter its API URL and key in the panel settings and enable Recursor support.
- Create additional accounts in the users section.

## Updating

```sh
sudo apt update
sudo apt install --only-upgrade powerdns-web
```

Updates restart the web service, so the panel may be briefly unavailable.

If APT asks whether to replace a modified `appsettings.json`, choose to keep the current configuration to retain your connection settings. Copies of the settings are saved to `/var/lib/powerdns-web/backups` before updates. These copies do not replace database backups.

## Checking service status

Check the service:

```sh
sudo systemctl status powerdns-web
```

View recent service messages:

```sh
sudo journalctl -u powerdns-web -n 100 --no-pager
```

If the panel does not start after installation, check the APT output and the MariaDB service status. If zones do not load, check the PowerDNS API URL and key, and confirm that the API is reachable from the panel's server.

## License

[MIT](LICENSE.txt).
