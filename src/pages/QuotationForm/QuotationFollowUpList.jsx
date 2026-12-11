import React, { useState, useEffect } from 'react';
import { ArrowLeft, MessageSquare, Plus, Calendar, User, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getQuotationFollowUps } from '../../services/quotationFollowUpService';
import QuotationFollowUpModal from './QuotationFollowUpModal';

export default function QuotationFollowUpList({ searchQuery = '', onOpenQuotation }) {
  const [groups, setGroups] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [selectedQuotationForFollowUp, setSelectedQuotationForFollowUp] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const fetchFollowUps = async () => {
    setIsLoading(true);
    try {
      const data = await getQuotationFollowUps({ searchQuery });
      setGroups(data);

      // If viewing a specific group, update its selected state with fresh records
      if (selectedGroup) {
        const updated = data.find(g => g.quotationNumber === selectedGroup.quotationNumber);
        if (updated) {
          setSelectedGroup(updated);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to fetch follow-ups');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchFollowUps();
  }, [searchQuery]);

  const handleOpenFollowUpModal = (latestRecord) => {
    setSelectedQuotationForFollowUp(latestRecord);
    setIsModalOpen(true);
  };

  const formatDate = (dateStr) => {
    if (!dateStr || dateStr === '-') return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (e) {
      return dateStr;
    }
  };

  // If an individual quotation is selected, render the Quotation Follow-Up History View
  if (selectedGroup) {
    const { quotationNumber, latestRecord, history } = selectedGroup;
    const status = (latestRecord.quotationStatus || 'Active').trim();
    const isAccepted = status.toLowerCase() === 'accepted';
    const isRejected = status.toLowerCase() === 'rejected';

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-white overflow-hidden">
        
        {/* Header Bar */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSelectedGroup(null)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition shadow-sm"
              title="Back to Follow Ups"
            >
              <ArrowLeft size={14} /> Back to Follow Ups
            </button>
            <div className="h-4 w-[1px] bg-slate-200 hidden sm:block"></div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                onClick={() => onOpenQuotation && onOpenQuotation(quotationNumber, latestRecord?.quotationId)}
                className="font-bold text-sky-900 text-sm hover:underline cursor-pointer"
                title="Open Quotation"
              >
                {quotationNumber}
              </span>
              <span className="text-slate-400">•</span>
              <span className="font-semibold text-slate-700">{latestRecord.customerName}</span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-500">Quotation Date: {formatDate(latestRecord.quotationDate)}</span>
            </div>
          </div>

          {/* Action Button / Status Badge */}
          <div>
            {isAccepted ? (
              <span className="inline-flex items-center px-3 py-1 text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl shadow-sm">
                Accepted
              </span>
            ) : isRejected ? (
              <span className="inline-flex items-center px-3 py-1 text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 rounded-xl shadow-sm">
                Rejected
              </span>
            ) : (
              <button
                onClick={() => handleOpenFollowUpModal(latestRecord)}
                className="bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition shadow-md shadow-sky-100 flex items-center gap-1.5"
              >
                <Plus size={15} /> Follow Up
              </button>
            )}
          </div>
        </div>

        {/* History Table */}
        <div className="flex-1 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-xs text-slate-600 border-collapse min-w-[900px]">
            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 font-bold text-slate-700">
              <tr>
                <th className="py-3 px-4 w-12 text-center">#</th>
                <th className="py-3 px-4">Follow Up Date</th>
                <th className="py-3 px-4">Done By</th>
                <th className="py-3 px-4">Response</th>
                <th className="py-3 px-4 min-w-[280px]">Remarks</th>
                <th className="py-3 px-4">Next Follow Up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((record, index) => (
                <tr key={record.id || index} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4 text-center font-bold text-slate-400 text-[11px]">
                    {index + 1}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-800">
                    {formatDate(record.followUpDate)}
                    {index === 0 && (
                      <span className="ml-2 px-1.5 py-0.5 text-[10px] font-bold bg-sky-100 text-sky-800 rounded">
                        Latest
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-medium text-[11px]">
                      <User size={12} className="text-slate-400" />
                      {record.doneBy}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-700">
                    {record.response || '-'}
                  </td>
                  <td className="py-3 px-4 min-w-[280px] max-w-[450px]">
                    <div className="overflow-x-auto whitespace-pre-wrap break-words text-slate-600 font-normal">
                      {record.remarks || '-'}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    {record.nextFollowUp ? (
                      <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2 py-0.5 rounded-md font-medium text-[11px] border border-amber-200/60">
                        <Calendar size={12} className="text-amber-500" />
                        {formatDate(record.nextFollowUp)}
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Modal */}
        <QuotationFollowUpModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          quotationData={selectedQuotationForFollowUp}
          onSuccess={fetchFollowUps}
        />
      </div>
    );
  }

  // Main Follow-Up List View (1 latest row per quotation, no action column)
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white overflow-hidden">
      
      {/* Table Container */}
      <div className="flex-1 overflow-x-auto overflow-y-auto">
        <table className="w-full text-left text-xs text-slate-600 border-collapse min-w-[1000px]">
          <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 font-bold text-slate-700">
            <tr>
              <th className="py-3 px-4">Quotation No</th>
              <th className="py-3 px-4">Customer Name</th>
              <th className="py-3 px-4">Quotation Date</th>
              <th className="py-3 px-4">Follow Up Date</th>
              <th className="py-3 px-4">Done By</th>
              <th className="py-3 px-4">Response</th>
              <th className="py-3 px-4 min-w-[280px]">Remarks</th>
              <th className="py-3 px-4">Next Follow Up</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  <div className="flex items-center justify-center gap-2">
                    <Loader2 size={18} className="animate-spin text-sky-600" />
                    <span>Loading follow-up records...</span>
                  </div>
                </td>
              </tr>
            ) : groups.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <MessageSquare size={32} className="text-slate-300" />
                    <p className="font-semibold text-slate-600">No follow-up records found</p>
                    <p className="text-xs text-slate-400">Follow-ups added to quotations will appear here.</p>
                  </div>
                </td>
              </tr>
            ) : (
              groups.map((group) => {
                const { quotationNumber, latestRecord, history } = group;
                const status = (latestRecord.quotationStatus || 'Active').trim();
                const isAccepted = status.toLowerCase() === 'accepted';
                const isRejected = status.toLowerCase() === 'rejected';

                return (
                  <tr
                    key={quotationNumber}
                    onClick={() => setSelectedGroup(group)}
                    className="hover:bg-sky-50/50 cursor-pointer transition-colors group"
                  >
                    {/* Quotation No */}
                    <td className="py-3 px-4 font-bold text-sky-700 group-hover:text-sky-800">
                      <div className="flex items-center gap-2">
                        <span
                          onClick={(e) => {
                            if (onOpenQuotation) {
                              e.stopPropagation();
                              onOpenQuotation(quotationNumber, latestRecord?.quotationId);
                            }
                          }}
                          className="hover:underline cursor-pointer"
                          title="Open Quotation"
                        >
                          {quotationNumber}
                        </span>
                        {history && history.length > 1 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-600 rounded-full">
                            {history.length}
                          </span>
                        )}
                        {isAccepted && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                            Accepted
                          </span>
                        )}
                        {isRejected && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 rounded">
                            Rejected
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Customer Name */}
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {latestRecord.customerName}
                    </td>

                    {/* Quotation Date */}
                    <td className="py-3 px-4 text-slate-600">
                      {formatDate(latestRecord.quotationDate)}
                    </td>

                    {/* Follow Up Date */}
                    <td className="py-3 px-4 text-slate-600 font-medium">
                      {formatDate(latestRecord.followUpDate)}
                    </td>

                    {/* Done By */}
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-medium text-[11px]">
                        <User size={12} className="text-slate-400" />
                        {latestRecord.doneBy}
                      </span>
                    </td>

                    {/* Response */}
                    <td className="py-3 px-4 font-medium text-slate-700">
                      {latestRecord.response || '-'}
                    </td>

                    {/* Remarks (Wider with horizontal scroll) */}
                    <td className="py-3 px-4 min-w-[280px] max-w-[450px]">
                      <div className="overflow-x-auto whitespace-pre-wrap break-words text-slate-600 font-normal">
                        {latestRecord.remarks || '-'}
                      </div>
                    </td>

                    {/* Next Follow Up */}
                    <td className="py-3 px-4">
                      {latestRecord.nextFollowUp ? (
                        <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2 py-0.5 rounded-md font-medium text-[11px] border border-amber-200/60">
                          <Calendar size={12} className="text-amber-500" />
                          {formatDate(latestRecord.nextFollowUp)}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      <QuotationFollowUpModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        quotationData={selectedQuotationForFollowUp}
        onSuccess={fetchFollowUps}
      />
    </div>
  );
}
