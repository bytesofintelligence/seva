// "Good morning, Maya": time-of-day greeting using just the first name.
export function greeting(fullName: string | null | undefined): string {
  const hour = new Date().getHours();
  const timeOfDay = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = fullName?.trim().split(/\s+/)[0];
  return firstName ? `${timeOfDay}, ${firstName}` : timeOfDay;
}
