import React from 'react';

const DragScrollTable = ({ children, className = "", onScroll }) => {
  return (
    <div
      className={`overflow-x-auto overflow-y-auto flex-1 min-h-0 ${className}`}
      style={{ WebkitOverflowScrolling: 'touch' }}
      onScroll={onScroll}
    >
      {children}
    </div>
  );
};

export default DragScrollTable;
