// Old address for a job. Jobs now live at /job/[id]; this keeps old links working.
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function OldJobRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={`/job/${id}`} />;
}
