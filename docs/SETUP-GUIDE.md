# Local 65B Setup Guide

This guide is for Local 65B officers and stewards. You do not need to be a computer expert. Follow the steps in order. If you get stuck, stop and ask another officer for help rather than guessing.

The grievance files stay on the union hall computer. They are ordinary folders and PDF files. Even if this program is closed, you can still open the folders in File Explorer.

## 1. Install the program on the union hall Windows PC

1. Copy the installer file named **Local-65B-Grievance-File-System-Setup** onto the union hall computer.
2. Double-click the installer.
3. If Windows asks “Do you want to allow this app to make changes?”, choose **Yes**.
4. Leave the suggested install folder unless an officer has a reason to change it.
5. Keep the boxes checked for a **Desktop** shortcut and a **Start Menu** shortcut.
6. Click **Install**, then **Finish**.
7. Open **Local 65B Grievance File System** from the Desktop or Start Menu.

The first time it opens, it may take a few seconds. Leave the computer turned on while people are filing or looking up grievances.

You can also turn on **Start with Windows** from the small icon near the clock (the system tray). Right-click that icon to Open or Quit the program.

## 2. Pick the main Filing Folder

The Filing Folder is the one place on this computer where every Cabinet, Drawer, and File will live.

1. When the welcome box appears, click **Browse...** if you see it, or type the folder path.
2. A good choice is `C:\Local65B-Grievances`.
3. Click **Save filing folder**.

After that:

- A **Cabinet** is a top folder, such as `2026 Grievances` or `Arbitration`.
- A **Drawer** is a folder inside a Cabinet, such as `Maintenance` or `Rolling Mill`.
- A **File** is one grievance folder. It holds the PDFs and a small details file.

Do not put personal photos or unrelated papers in this folder. Keep it only for grievance records.

You can change the folder later in **Settings**, but only do that if an officer is moving the records on purpose.

## 3. Set up the office copier Scan-to-Folder Inbox

Most office copiers can scan a paper grievance and drop the PDF into a folder. This program watches that folder and shows a badge when scans are waiting.

1. Create a folder such as `C:\Local65B-Scan-Inbox`.
2. In this program, open **Settings**.
3. Set **Copier Inbox Folder** to that folder and click **Save folders**.
4. On the copier, ask whoever maintains it to set up **Scan to Folder** (sometimes called Scan to SMB or Scan to Network Folder).
5. Point the copier at `C:\Local65B-Scan-Inbox` on the union hall PC.
6. Scan a test page. Open **Inbox** in this program. You should see the waiting scan, a preview, and a **File This Scan** button.

When a scan is waiting:

1. Open **Inbox**.
2. Check the preview.
3. Choose the Cabinet, Drawer, and File, or type a new File name.
4. Click **File This Scan**.

If the copier cannot reach the folder, the scan will not appear. That is a copier setup issue, not a lost grievance. Keep the paper original until the PDF is filed.

## 4. Pair a USB Backup Drive

Filing never waits for backup. Still, keep a USB backup drive so a broken computer does not wipe out the records.

1. Plug the USB backup drive into the union hall PC.
2. Open **Backups**.
3. If the drive is listed, click **Set Up as Backup Drive**. If it is not listed, click **Browse...** or type the drive letter, such as `E:\`, then click **Set Up as Backup Drive**.
4. Wait until the page says the backup is synced.

After pairing:

- When the USB drive is plugged in, new scans and edits copy over by themselves. The top of the screen shows a green backup status.
- When the USB drive is unplugged, you can still scan and file. An amber banner tells you the drive is missing and how many files are waiting.
- When you plug the same drive back in, the program catches up automatically.

Use one dedicated backup drive. Do not use a random thumb drive that also carries other files. The program writes a small marker file so it only syncs to the paired drive.

To unpair later, use **Unpair** on the Backups page. Unpairing does **not** erase the copies already on the USB drive.

### Optional second internal drive

If the PC has a second internal drive, such as `D:`:

1. Open **Backups**.
2. Check **Keep a second copy on another drive**.
3. Choose or type a folder such as `D:\Local65B-Backup`.
4. Click **Save mirror settings**.

This second copy stays inside the computer. It is extra protection. It does not replace the USB drive you can take off-site.

## 5. Scan from a phone on Union Hall Wi-Fi

A steward can photograph paper pages with a phone and send them to the hall computer. The phone and the computer must be on the **same Union Hall Wi-Fi**.

1. On the hall computer, open **Scan**, then **Scan with Phone**.
2. A QR code and a web link appear.
3. On the phone, connect to Union Hall Wi-Fi.
4. Open the phone camera and scan the QR code, or type the link into the phone browser.
5. If the phone asks for a password, use the Steward or Officer password.
6. Tap **Take Photo / Add Page** for each page.
7. Turn, crop, or darken a page if needed.
8. Leave **Send to Copier Inbox** selected unless you already know the exact File.
9. Tap **Send pages**.

The pages arrive as a PDF. If they went to the Inbox, file them the same way as a copier scan.

The hall computer must stay awake. If it is asleep or turned off, the phone cannot send pages.

## 6. Set up $0/month remote access

Remote access lets an officer or steward look up files or send a phone scan when they are not in the hall. The files still stay on the union hall computer. Nothing is uploaded to a public cloud storage account.

The hall PC must stay powered on, awake, and connected.

There are two free options. **Tailscale is recommended.**

### Option A: Tailscale (recommended)

Tailscale makes a private connection. The files are not published on the open internet.

1. On the union hall computer, go to [https://tailscale.com](https://tailscale.com), install Tailscale, and sign in.
2. On each phone or home computer that needs access, install the Tailscale app and sign in with the **same** account.
3. Leave Tailscale running.
4. In this program, open **Settings** and look at the Remote access section. It will show whether Tailscale is installed and the Tailscale address.
5. Open that address on the phone or home computer, then sign in with the Officer or Steward password.

Tailscale is free for a small group. Check Tailscale’s current free plan if more people need access later.

### Option B: Cloudflare Tunnel

Cloudflare Tunnel can give a private `https` link. Phones do not need an extra app. The link should still be treated as private, and every visitor still needs the password.

1. Create a free Cloudflare account and use a domain name the local controls.
2. Install the Cloudflare Tunnel program (`cloudflared`) on the union hall computer.
3. Point the tunnel at this program on the hall PC (port **3847** unless an officer changed it).
4. In **Settings**, paste the `https` address into **Remote web address**, then save.
5. Share the address only with officers and stewards who need it.

Cloudflare’s tunnel service can be used at $0/month for this kind of private hall access. Do not post the link on a public website or social media.

### Passwords and roles

Before anyone uses a phone or another computer, an officer should set passwords in **Settings**:

- **Officer** can change settings, backups, and trash.
- **Steward** can look up files, search, and send scans.

On the hall computer itself, the program can open without a password so filing stays quick. Turn that off in Settings if the hall PC is in a place where others can walk up and use it.

Keep the PC awake. If Windows sleep is on, remote phones will fail even when the passwords are correct. An officer can set the hall PC to stay awake while plugged in.

## Everyday reminders

- Scan or drop papers into the Inbox as soon as you can. Do not leave originals in a truck or locker.
- Use Search to find a member name, grievance number, or a word from a scanned page.
- Deleting a PDF or File sends it to **Safe Trash**. You can restore it. Only an officer should empty trash for good.
- Inside a File, **Export Full Packet** makes one PDF for Step 3 or arbitration.
- If Search looks out of date after someone copied folders in File Explorer, open **Settings** and click **Rebuild Search Index**.

If something looks wrong, stop filing on that screen, write down what you clicked, and ask an officer. The folders and PDFs are still on the computer even if the program needs to be reopened.
