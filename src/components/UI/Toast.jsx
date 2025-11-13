import React from 'react';

const Toast = ({ toasts, removeToast }) => {
  return (
    <div className="fixed top-4 right-4 z-50 space-y-2">
      {toasts.map(t => (
        <div
          key={t.id}
          className={`max-w-sm w-full bg-white shadow-md rounded-md p-3 border ${t.type === 'error' ? 'border-red-200' : 'border-gray-200'}`}
        >
          <div className="flex items-start space-x-2">
            <div className="flex-1">
              <div className="text-sm text-gray-800">{t.message}</div>
            </div>
            <button className="text-gray-400 hover:text-gray-600" onClick={() => removeToast(t.id)}>×</button>
          </div>
        </div>
      ))}
    </div>
  );
};

export default Toast;
