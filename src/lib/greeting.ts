export function timeOfDay(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

// "Good morning, Maya": time-of-day greeting using just the first name.
export function greeting(fullName: string | null | undefined): string {
  const firstName = fullName?.trim().split(/\s+/)[0];
  return firstName ? `${timeOfDay()}, ${firstName}` : timeOfDay();
}
