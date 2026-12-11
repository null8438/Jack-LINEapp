import { ExpenseForm } from '../components/ExpenseForm';
import { useApp } from '../lib/store';

export function AddTab({ onDone }: { onDone: (msg: string) => void }) {
  const { dispatch } = useApp();
  return (
    <div className="tab-body">
      <section className="card">
        <div className="card-title">立替を登録</div>
        <ExpenseForm
          autoFocus
          submitLabel="登録する"
          onSubmit={(v) => {
            dispatch({ type: 'addExpense', expense: v });
            onDone(`「${v.title}」を登録しました`);
          }}
        />
      </section>
    </div>
  );
}
