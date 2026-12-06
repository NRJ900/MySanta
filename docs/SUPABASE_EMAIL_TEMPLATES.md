# Supabase Auth Email Templates (MySanta)

Supabase Auth sends the **Confirm Signup** and **Reset Password** emails directly. To replace Supabase's default plain email with the dark **MySanta** design, go to:

**Supabase Dashboard → Authentication → Email Templates** and paste the HTML below.

---

## 1. Confirm Signup

**Subject**: `Verify your MySanta account`

```html
<!DOCTYPE html>
<html>
  <body style="margin:0;padding:40px 16px;background:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f4f4f5;">
    <div style="max-width:540px;margin:0 auto;background:#111114;border:1px solid #27272a;border-radius:12px;overflow:hidden;">
      <div style="height:3px;background:#e11d48;"></div>
      <div style="padding:24px 32px;border-bottom:1px solid #222227;">
        <span style="display:inline-block;width:26px;height:26px;line-height:26px;text-align:center;background:#e11d48;border-radius:6px;color:#fff;font-weight:700;font-size:13px;">M</span>
        <span style="margin-left:8px;font-size:15px;font-weight:600;color:#fafafa;">MySanta</span>
      </div>
      <div style="padding:28px 32px;">
        <h1 style="margin:0 0 14px;font-size:20px;font-weight:600;color:#fafafa;">Confirm your email address</h1>
        <p style="margin:0 0 16px;color:#d4d4d8;font-size:14px;line-height:1.6;">
          Welcome to MySanta! Verify your email to join Secret Santa events, receive anonymous challenges, and chat with your Secret Santa.
        </p>
        <div style="margin:24px 0;">
          <a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">
            Verify Email &rarr;
          </a>
        </div>
        <p style="margin:0;color:#71717a;font-size:12px;">If you did not create a MySanta account, you can safely ignore this email.</p>
      </div>
    </div>
  </body>
</html>
```

---

## 2. Reset Password

**Subject**: `Reset your MySanta password`

```html
<!DOCTYPE html>
<html>
  <body style="margin:0;padding:40px 16px;background:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f4f4f5;">
    <div style="max-width:540px;margin:0 auto;background:#111114;border:1px solid #27272a;border-radius:12px;overflow:hidden;">
      <div style="height:3px;background:#e11d48;"></div>
      <div style="padding:24px 32px;border-bottom:1px solid #222227;">
        <span style="display:inline-block;width:26px;height:26px;line-height:26px;text-align:center;background:#e11d48;border-radius:6px;color:#fff;font-weight:700;font-size:13px;">M</span>
        <span style="margin-left:8px;font-size:15px;font-weight:600;color:#fafafa;">MySanta</span>
      </div>
      <div style="padding:28px 32px;">
        <h1 style="margin:0 0 14px;font-size:20px;font-weight:600;color:#fafafa;">Reset your password</h1>
        <p style="margin:0 0 16px;color:#d4d4d8;font-size:14px;line-height:1.6;">
          Click the button below to choose a new password for your MySanta account.
        </p>
        <div style="margin:24px 0;">
          <a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">
            Reset Password &rarr;
          </a>
        </div>
        <p style="margin:0;color:#71717a;font-size:12px;">If you did not request a password reset, you can safely ignore this email.</p>
      </div>
    </div>
  </body>
</html>
```
