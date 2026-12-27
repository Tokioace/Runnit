// Legacy results can contain an address or an account identifier in place of a nickname.
export function displayRunnerName(value: unknown): string {
  if (typeof value!=='string') return 'RUNNER';
  const name=value.trim();
  return name && [...name].length<=24 && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069@]/.test(name) &&
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(name) ? name : 'RUNNER';
}
