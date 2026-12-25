// Password reset page — opened from an admin-issued one-time link
// (/reset-password?token=...). Peeks the token first so a dead link says so
// before the user types anything, then consumes it on submit. A successful
// reset revokes every session and refresh token server-side, so the only
// next step is signing in with the new password.

import { useState } from "react";
import {
  Button,
  Field,
  Input,
  MessageBar,
  Spinner,
  Text,
  Title2,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PASSWORD_MIN_LENGTH } from "../../shared/limits";
import { useApi } from "../lib/api-context";
import { apiErrorText } from "../lib/apiError";

const useStyles = makeStyles({
  page: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: tokens.colorNeutralBackground1,
    padding: "16px",
    boxSizing: "border-box",
  },
  card: {
    width: "100%",
    maxWidth: "440px",
    padding: "40px",
    borderRadius: "8px",
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    background: tokens.colorNeutralBackground2,
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    boxSizing: "border-box",
  },
  muted: { color: tokens.colorNeutralForeground3 },
});

export function ResetPassword() {
  const styles = useStyles();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const api = useApi();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const peek = useQuery({
    queryKey: ["password-reset-peek", token],
    queryFn: () => api.peekPasswordReset(token),
    enabled: token.length > 0,
    retry: false,
  });

  const mismatch = confirm.length > 0 && confirm !== password;
  const canSubmit =
    !busy && password.length >= PASSWORD_MIN_LENGTH && confirm === password;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await api.consumePasswordReset(token, password);
      setDone(true);
    } catch (err) {
      setError(apiErrorText(err, t("resetPassword.invalid")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <Title2>{t("resetPassword.title")}</Title2>
        {done ? (
          <>
            <MessageBar intent="success">{t("resetPassword.done")}</MessageBar>
            <Button appearance="primary" onClick={() => navigate("/login")}>
              {t("resetPassword.goLogin")}
            </Button>
          </>
        ) : !token || peek.isError ? (
          <>
            <MessageBar intent="error">{t("resetPassword.invalid")}</MessageBar>
            <Text className={styles.muted}>
              {t("resetPassword.invalidHint")}
            </Text>
            <Button onClick={() => navigate("/login")}>
              {t("resetPassword.goLogin")}
            </Button>
          </>
        ) : peek.isLoading ? (
          <Spinner label={t("common.loading")} />
        ) : (
          <>
            <Text className={styles.muted}>
              {t("resetPassword.forAccount", {
                username: peek.data?.username ?? "",
              })}
            </Text>
            {error && <MessageBar intent="error">{error}</MessageBar>}
            <Field
              label={t("resetPassword.newPassword")}
              hint={t("resetPassword.passwordHint", {
                count: PASSWORD_MIN_LENGTH,
              })}
            >
              <Input
                type="password"
                autoFocus
                autoComplete="new-password"
                value={password}
                onChange={(_, d) => setPassword(d.value)}
              />
            </Field>
            <Field
              label={t("resetPassword.confirmPassword")}
              validationState={mismatch ? "error" : "none"}
              validationMessage={
                mismatch ? t("resetPassword.mismatch") : undefined
              }
            >
              <Input
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(_, d) => setConfirm(d.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void submit();
                }}
              />
            </Field>
            <Button
              appearance="primary"
              disabled={!canSubmit}
              onClick={() => void submit()}
            >
              {busy ? <Spinner size="tiny" /> : t("resetPassword.submit")}
            </Button>
            <Text className={styles.muted}>
              {t("resetPassword.revokeNote")}
            </Text>
          </>
        )}
      </div>
    </div>
  );
}
