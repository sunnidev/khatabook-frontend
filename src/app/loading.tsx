import { LoadingState } from '@/components/states';

export default function RootLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <LoadingState />
    </div>
  );
}
