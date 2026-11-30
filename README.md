# OAS

This is the administration system for the Oxfordshire Acro Society. It is the code that runs [https://www.oxfordshireacrosociety.co.uk/](https://www.oxfordshireacrosociety.co.uk/).

### Features

#### Membership management
- **Authentication**: Secure user registration, login, and password recovery.
- **Roles & Permissions**: Support for Administrators, Reviewers, and Standard Members.
- **Profile Management**: Admins can manage members details.
- **Membership Status**: Tracking of active/inactive members and honorary statuses.
#### Event scheduling and attendance
- **Event Scheduling**: Administrators can schedule training sessions and jams.
- **Booking System**: Members can book upcoming sessions.
- **book in via nfc or qr code**: Attendees can book in via nfc tag or qr code.
- **Attendance Tracking**: Track attendance for each event.
- **Analysis**: Reports and graphs of attendance data.
#### Financials
- **Open Banking Integration (Gocardless)**: Automatically pull transactions and link with members.
- **Financial Reporting**: Generate reports on income, expenses, and member balances.
- **Credits**: Management and tracking of members credits.
- **Credit Expiry**: Credits can be configured to expire after a certain period.
- **Credit Transfer**: Admins can transfer users credits to other users.
- **Financial Analysis**: Generate reports and graphs of financial data.
#### Chat
- **Chat**: Provides members communication with an Admin or AI assistant.
- **AI tools**: Members can book in or query their credit balance through the chat interface.
#### Administration
- **Notifications** Members will recieve emails notifactions about their credit balance and booking vigilance.
- **Administration**: Admins can administer everything.
- **Reviewers**: Reviewers can monitor data.
- **Backups**: Daily database snapshots with configurable offsite transfer.
- **Content Management**: Admins can manage content.

### Installation

See the [docker_v2](docker_v2)

Initialize the database: ```mix ecto.create```
Run the migrations: ```mix ecto.migrate```
Start the server: ```iex -S mix phx.server```
Start the admin ui ```cd oas-web && npm run start && cd ../```
Start the public ui ```cd oas-web-public && npm run start && cd ../```

#### With clawswap

[clawswap](https://github.com/cbishopvelti/clawswap) runs the three dev servers above in one zellij or tmux session and switches the checkout between branches and pull requests. Its settings are in [clawswap.exs](clawswap.exs).

Install clawswap once ([instructions](https://cbishopvelti.github.io/clawswap/install.html)), then from this folder:

```bash
clawswap doctor      # checks what it needs is installed
clawswap up          # mix deps.get, migrations and npm install as needed, then the servers
clawswap switch 81   # a branch name or a PR number
clawswap down
```

The branch list is at http://localhost:27390/p/oas. While `clawswap up` is running, the admin and public UIs also show it in the bottom right corner: a button with the current branch that opens the list, and a Pull button. They reload the page when a switch or pull is done. The menu is only in `npm run start`, never in a production build, and it stays hidden when clawswap isn't running. Open the UIs on `localhost` (not `127.0.0.1`) for the list to load. If `clawswap.exs` gets another `port` or `name`, set `REACT_APP_CLAWSWAP_URL` (for example `http://localhost:27390/p/oas`) in each UI's `.env`.

To setup an admin user, register through the UI then reset your password. In the dev environment, the reset email will be available at /dev/mailbox.
Open the sqlite database manually and set is_admin to true for that user.

### Deployment

see [README_v2_prod.md](README_v2_prod.md)

### Lisence

This project is **proprietary software**. All rights are reserved by Christopher Bishop. 
Unauthorized copying, modification, or distribution of these files is strictly prohibited.
