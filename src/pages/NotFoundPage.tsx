import Button from '../components/Button';
import EmptyState from '../components/EmptyState';

export default function NotFoundPage() {
  return (
    <EmptyState
      title="الصفحة غير موجودة"
      description="الرابط الذي فتحته غير صحيح أو أن المحتوى لم يعد متاحاً."
      action={
        <Button to="/subjects" variant="secondary">
          تصفح المواد
        </Button>
      }
    />
  );
}
