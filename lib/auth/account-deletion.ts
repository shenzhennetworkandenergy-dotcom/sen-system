export const accountDeletionPath = "/account-deletion";
export const accountDeletionLogin =
  `/login?${new URLSearchParams({ method: "username", next: accountDeletionPath })}`;
