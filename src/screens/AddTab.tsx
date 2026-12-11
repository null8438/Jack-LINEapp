import { ExpenseForm } from '../components/ExpenseForm';
import { useApp } from '../lib/store';

export function AddTab({ onDone }: { onDone: (msg: string) => void }) {
  const { dispatch } = useApp();
  return (
    <div className="tab-body">
      <section className="card">
        <ExpenseForm
          autoFocus
          submitLabel="登録"
          onSubmit={(v) => {
            dispatch({ type: 'addExpense', expense: v });
            onDone('登録しました');
          }}
        />
      </section>
    </div>
  );
}
