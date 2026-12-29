// Runs daily on Netlify and asks the site to delete expired rooms. Does nothing until the keys are added.
export default async () => {
  if (!process.env.CRON_SECRET) return;
  await fetch(`${process.env.URL}/api/cleanup`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
};
export const config = { schedule: "17 3 * * *" };
